// Etapa 3. El informativo de la mañana y su canal de podcast privado.
import { feedXml } from "./feed.js";
import { feedToken } from "./auth.js";
import { isDue, madrid } from "./clock.js";
import { getDoc, listDocs, putDocs, sweep } from "./store.js";
import { refreshSources } from "./sources.js";
import { sendAudio } from "./voice.js";
import { spending } from "./openrouter.js";
import { dateText } from "./program.js";
const MORNING = "manana"; // id del documento «schedule»

// /podcast/<token>.xml y /podcast/<token>/<id>.mp3. Quien tenga la dirección puede oírlo: por eso el token es largo y no se enseña.
export async function podcast(request, env, url){
  const m = /^\/podcast\/([0-9a-f]{40})(?:\.xml|\/([\w-]{1,80})\.mp3)$/.exec(url.pathname);
  if (!m || !["GET", "HEAD"].includes(request.method) || !env.ACCESS_CODE || m[1] !== await feedToken(env.ACCESS_CODE)) return new Response("No existe", { status: 404 });
  if (m[2]) return sendAudio(request, env, `programa/${m[2]}.mp3`);
  const episodes = (await listDocs(env, "program")).filter(p => p.data.show === MORNING && p.data.state === "ready").sort((a, b) => b.data.readyAt - a.data.readyAt).slice(0, 30)
    .map(({ id, data: d }) => ({ id, title: d.title, at: d.readyAt, seconds: d.seconds, bytes: d.bytes, chapters: d.chapters.map(c => ({ title: c.title, start: c.start, sources: [...c.videos.map(v => ({ title: "Vídeo: " + (d.videos.find(x => x.id === v)?.channel || "YouTube"), url: "https://www.youtube.com/watch?v=" + v })), ...c.checks.flatMap(k => k.sources)] })) }));
  const xml = feedXml({ title: env.SHOW_NAME || "Mi informativo", description: "Informativo personal hecho con IA. Privado.", base: url.origin, token: m[1], episodes });
  return new Response(request.method === "HEAD" ? null : xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" } });
}
export async function startMorning(env, now = Date.now(), force = false){
  const doc = await getDoc(env, "schedule", MORNING), plan = doc?.data;
  if (!plan || (!force && !isDue(plan, now))) return "no toca";
  const date = madrid(now).date, id = `${MORNING}-${date}${force ? "-" + (now % 1e6) : ""}`, spent = env.MONTHLY_LIMIT_USD ? await spending(env).catch(() => null) : null;
  if (spent?.month >= Number(env.MONTHLY_LIMIT_USD)) return await putDocs(env, [{ kind: "schedule", id: MORNING, at: now, data: { ...plan, last: date, problem: `Hoy no hay informativo: este mes llevas ${spent.month.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $ y el límite es ${env.MONTHLY_LIMIT_USD} $.` } }]), "límite";
  // Primero se apunta el día y luego se empieza: si el servidor repite la ejecución, no salen dos.
  await putDocs(env, [{ kind: "schedule", id: MORNING, at: Math.max(now, doc.at + 1), data: { ...plan, last: force ? plan.last : date, problem: "" } },
    { kind: "program", id, at: now, data: { show: MORNING, title: "Informativo del " + dateText(now).replace(/ de \d+$/, "").replace(",", ""), request: plan.request, minutes: plan.minutes, format: plan.format || "solo", videos: [], state: "working", stage: "Empezando…", createdAt: now } }]);
  await env.PROGRAMS.create({ id, params: { id } });
  return id;
}
// Lo que se hace cada media hora.
export async function tick(env, now = Date.now()){
  const out = { morning: await startMorning(env, now).catch(e => "error: " + e.message) };
  if (out.morning === "no toca") out.sources = await refreshSources(env, 20, now).catch(e => "error: " + e.message); // no se juntan: 50 peticiones por ejecución
  if (madrid(now).minutes < 30){ // una vez al día, de madrugada
    const old = (await listDocs(env, "program")).filter(p => now - (p.data.createdAt || p.at) > 29 * 864e5); // su audio caduca a los 30 días
    if (old.length) await putDocs(env, old.map(p => ({ kind: "program", id: p.id, at: now, gone: true })));
    await sweep(env);
  }
  console.log(JSON.stringify({ tick: out }));
  return out;
}
