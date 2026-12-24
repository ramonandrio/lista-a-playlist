// YouTube con la clave del servidor: cuenta las 100 búsquedas diarias y guarda las respuestas para no repetirlas.
import { bump, cached, count } from "./store.js";
import { quotaDay } from "./clock.js";
export class Problem extends Error { constructor(status, code, message){ super(message); this.name = "Problem"; this.status = status; this.code = code } }
export const SEARCHES = 100;
const DAYS = { search: 7, videos: 1, channels: 7, playlistItems: 1 / 24 }; // cuánto se guarda cada tipo de respuesta (YouTube permite 30 días como mucho)
// Cada día hay shorts nuevos, y las habituales se repiten a diario; las canciones no cambian.
const keepFor = (name, query) => name === "search" && /#shorts/i.test(query.get("q") || "") ? 1 : DAYS[name];

export async function youtube(env, name, params){
  if (!(name in DAYS)) throw new Problem(404, "unknown", "Eso no existe.");
  const query = new URLSearchParams(params); query.delete("key"); query.sort();
  const day = quotaDay(), make = async () => {
    if (name === "search" && await count(env, day, "search") >= SEARCHES) throw new Problem(429, "quota", "No quedan búsquedas de YouTube por hoy.");
    const r = await fetch(`${env.YOUTUBE_BASE || "https://www.googleapis.com/youtube/v3"}/${name}?${query}&key=${env.YOUTUBE_API_KEY}`), j = await r.json().catch(() => null), why = j?.error?.errors?.[0]?.reason || "";
    if (name === "search" && r.status < 500) await bump(env, day, "search");
    if (r.ok) return j;
    if (/quotaExceeded|dailyLimit/i.test(why)){ if (name === "search") await bump(env, day, "search", SEARCHES); throw new Problem(429, "quota", "YouTube no permite más búsquedas por hoy.") }
    throw new Problem(502, why || "youtube", j?.error?.message || "YouTube no responde.");
  };
  return (await cached(env, `yt/${name}?${query}`, keepFor(name, query), make)).value;
}
export const ytFor = env => (name, params) => youtube(env, name, params); // la forma que esperan core/youtube.js y core/planner.js
