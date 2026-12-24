// Etapa 2. Canales que sigue la persona. Leer un canal no gasta búsquedas: cuesta 1 unidad de las 10.000 diarias.
import { db, listDocs } from "./store.js";
import { Problem, ytFor } from "./youtube.js";
import { details } from "../app/js/core/youtube.js";
import { videoIdFrom } from "../app/js/core/text.js";
const KEEP = 14 * 864e5;

// Acepta @nombre, enlace al canal o enlace a cualquier vídeo suyo. Devuelve {id, name, handle, thumb, uploads}.
export async function findChannel(env, text){
  const yt = ytFor(env), t = String(text || "").trim(), video = videoIdFrom(t), id = /(?:channel\/|^)(UC[\w-]{22})/.exec(t)?.[1], handle = /(?:youtube\.com\/|^)@([\w.·-]{3,60})/u.exec(t)?.[1];
  const which = id ? { id } : handle ? { forHandle: "@" + handle } : video ? { id: (await details(yt, [video]))[0]?.channelId } : null;
  if (!which || Object.values(which)[0] === undefined) throw new Problem(400, "channel", "Escribe el @ del canal o pega un enlace suyo.");
  const c = (await yt("channels", { part: "snippet,contentDetails", ...which, fields: "items(id,snippet(title,customUrl,thumbnails/default/url),contentDetails/relatedPlaylists/uploads)" })).items?.[0];
  if (!c) throw new Problem(404, "channel", "No encuentro ese canal.");
  return { id: c.id, name: c.snippet.title, handle: c.snippet.customUrl || "", thumb: c.snippet.thumbnails?.default?.url || "", uploads: c.contentDetails.relatedPlaylists.uploads };
}
// Mira los canales que llevan más tiempo sin mirarse. Máximo 20 por vuelta: el plan gratuito permite 50 peticiones por ejecución.
export async function refreshSources(env, max = 20, now = Date.now()){
  const base = await db(env), yt = ytFor(env), sources = (await listDocs(env, "source")).filter(s => s.data.on !== false);
  const { results } = await base.prepare("SELECT id, at FROM checked").all(), last = new Map(results.map(r => [r.id, r.at]));
  const due = sources.filter(s => now - (last.get(s.id) || 0) > 50 * 6e4).sort((a, b) => (last.get(a.id) || 0) - (last.get(b.id) || 0)).slice(0, max), found = [];
  for (const s of due){
    const r = await yt("playlistItems", { part: "contentDetails", playlistId: s.data.uploads, maxResults: 25, fields: "items/contentDetails(videoId,videoPublishedAt)" }).catch(() => null); // un canal roto no para a los demás
    if (r) found.push(...(r.items || []).filter(i => now - Date.parse(i.contentDetails.videoPublishedAt) < KEEP).map(i => i.contentDetails.videoId));
    await base.prepare("INSERT INTO checked(id, at) VALUES(?1, ?2) ON CONFLICT(id) DO UPDATE SET at = excluded.at").bind(s.id, now).run();
  }
  const known = new Set((await base.prepare("SELECT id FROM fresh").all()).results.map(r => r.id)), options = (await details(yt, found.filter(id => !known.has(id)))).filter(o => o.short);
  if (options.length) await base.batch(options.map(o => base.prepare("INSERT OR IGNORE INTO fresh(id, at, json) VALUES(?1, ?2, ?3)").bind(o.id, Date.parse(o.date) || now, JSON.stringify(o))));
  await base.prepare("DELETE FROM fresh WHERE at < ?1").bind(now - KEEP).run();
  return { checked: due.length, added: options.length };
}
export async function freshVideos(env, days = 7, now = Date.now()){
  const on = new Set((await listDocs(env, "source")).filter(s => s.data.on !== false).map(s => s.id));
  const { results } = await (await db(env)).prepare("SELECT json FROM fresh WHERE at > ?1 ORDER BY at DESC LIMIT 200").bind(now - days * 864e5).all();
  return results.map(r => JSON.parse(r.json)).filter(o => on.has(o.channelId));
}
