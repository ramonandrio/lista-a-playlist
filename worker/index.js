// Servidor de la web: da acceso, guarda los datos y habla con YouTube y OpenRouter con claves que el navegador nunca ve.
// Los archivos de app/ los sirve Cloudflare directamente; aquí solo llegan /api/* y /podcast/*.
import { isAllowed, login, logout, pairing } from "./auth.js";
import { cached, count, docsSince, putDocs } from "./store.js";
import { quotaDay } from "./clock.js";
import { orFetch, spending } from "./openrouter.js";
import { makeVoice, scripts, sendAudio, VIDEO_ID } from "./voice.js";
import { Problem, SEARCHES, youtube } from "./youtube.js";
import { findChannel, freshVideos, refreshSources } from "./sources.js"; // etapa 2
import { podcast, startMorning, tick } from "./podcast.js"; // etapa 3
import { feedToken } from "./auth.js";
const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function usage(env){
  const used = Math.min(SEARCHES, await count(env, quotaDay(), "search"));
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).format(new Date()).split(":").map(Number);
  return { searches: { used, left: SEARCHES - used, resetAt: Date.now() + (1440 - h * 60 - m) * 6e4 }, spending: (await cached(env, "or/key", 5 / 1440, () => spending(env)).catch(() => null))?.value ?? null };
}
async function newProgram(env, b){
  const videos = (Array.isArray(b.videos) ? b.videos : []).filter(v => VIDEO_ID.test(v?.id || "")).slice(0, 10).map(v => ({ id: v.id, title: String(v.title || "").slice(0, 200), channel: String(v.channel || "").slice(0, 100), thumb: String(v.thumb || ""), date: String(v.date || ""), sec: Number(v.sec) || 0 }));
  const request = String(b.request || "").trim().slice(0, 1000); if (!request) throw new Problem(400, "request", "Falta la petición.");
  const id = crypto.randomUUID(), now = Date.now();
  await putDocs(env, [{ kind: "program", id, at: now, data: { request, minutes: Math.min(30, Math.max(3, Number(b.minutes) || 10)), format: b.format === "duo" ? "duo" : "solo", videos, title: "", state: "working", stage: "Empezando…", createdAt: now } }]);
  await env.PROGRAMS.create({ id, params: { id } }); // sigue solo en el servidor aunque se cierre la web
  return { id };
}
async function api(request, env, url){
  const [, , area, name] = url.pathname.split("/"), is = m => request.method === m;
  if (area === "sync" && is("GET")) return json(await docsSince(env, Number(url.searchParams.get("since")) || 0));
  if (area === "sync" && is("POST")){ const { docs } = await request.json(); if (!Array.isArray(docs) || docs.length > 100) throw new Problem(400, "docs", "Demasiados datos de una vez."); return json({ saved: await putDocs(env, docs) }) }
  if (area === "usage" && is("GET")) return json(await usage(env));
  if (area === "config" && is("GET")) return json({ googleClientId: env.GOOGLE_CLIENT_ID || "" });
  if (area === "yt" && is("GET")) return json(await youtube(env, name, url.searchParams));
  if (area === "ai" && name === "chat" && is("POST")){
    const r = await orFetch(env, "/chat/completions", { method: "POST", body: await request.text() });
    // Un 401 de OpenRouter es que su clave no vale; se cambia a 424 para que la web no crea que ha caducado el acceso.
    return new Response(r.body, { status: r.status === 401 ? 424 : r.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }
  if (area === "ai" && name === "models" && is("GET")) return new Response((await orFetch(env, "/models")).body, { headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=86400" } });
  if (area === "scripts" && is("POST")) return json({ scripts: await scripts(env, (await request.json()).ids) });
  if (area === "voice" && is("POST")){ const v = await request.json(); if (!VIDEO_ID.test(v.id || "")) throw new Problem(400, "id", "Ese vídeo no vale."); return json(await makeVoice(env, v)) }
  if (area === "voice" && (is("GET") || is("HEAD")) && VIDEO_ID.test(name?.replace(/\.mp3$/, "") || "")) return sendAudio(request, env, `voz/${name.replace(/\.mp3$/, "")}.mp3`);
  if (area === "logout" && is("POST")) return logout(request);
  if (area === "pair" && is("POST")) return json(await pairing(env));
  // Etapa 2: fuentes y programas
  if (area === "channel" && is("GET")) return json(await findChannel(env, url.searchParams.get("q")));
  if (area === "fresh" && is("GET")) return json({ options: await freshVideos(env, Math.min(14, Number(url.searchParams.get("days")) || 7)) });
  if (area === "fresh" && is("POST")) return json(await refreshSources(env));
  if (area === "programs" && is("POST")) return json(await newProgram(env, await request.json()));
  if (area === "programs" && (is("GET") || is("HEAD")) && /^[\w-]{1,80}\.mp3$/.test(name || "")) return sendAudio(request, env, "programa/" + name);
  // Etapa 3: informativo de la mañana
  if (area === "podcast" && is("GET")) return json({ url: `${url.origin}/podcast/${await feedToken(env.ACCESS_CODE)}.xml` });
  if (area === "morning" && is("POST")) return json({ id: await startMorning(env, Date.now(), true) });
  throw new Problem(404, "unknown", "Eso no existe.");
}
export default {
  async fetch(request, env){
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/login" && request.method === "POST") return await login(request, env);
      if (url.pathname.startsWith("/podcast/")) return await podcast(request, env, url); // etapa 3
      if (!url.pathname.startsWith("/api/")) return new Response("No existe", { status: 404 });
      if (!(await isAllowed(request, env))) return json({ error: "login", message: "Escribe tu código de acceso." }, 401);
      return await api(request, env, url);
    } catch (e){
      if (e instanceof Problem) return json({ error: e.code, message: e.message }, e.status);
      if (e.name === "AIError") return json({ error: e.code, message: e.message, fatal: e.fatal }, 502);
      console.error(e.stack || e); return json({ error: "server", message: "Algo ha fallado en el servidor." }, 500);
    }
  },
  async scheduled(event, env){ await tick(env, event.scheduledTime) }, // etapas 2 y 3: cada media hora
};
