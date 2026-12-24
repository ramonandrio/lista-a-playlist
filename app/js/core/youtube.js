// Buscar en YouTube gastando lo mínimo. yt(nombre, parámetros) → JSON: en la web pasa por /api/yt; en el servidor es directo.
// Costes: search gasta 1 de las 100 búsquedas diarias. videos, channels y playlistItems no tocan ese límite.
import { plain, seconds, videoIdFrom } from "./text.js";
const FIELDS = "items(id,snippet(title,channelTitle,channelId,publishedAt,thumbnails/medium/url),contentDetails/duration,statistics/viewCount,player(embedWidth,embedHeight))";
// YouTube no dice si un vídeo es un short: se mira que sea vertical y dure hasta 3 minutos. Sin medidas, se acepta.
export const isShort = v => { const s = seconds(v.contentDetails?.duration); return s > 0 && s <= 180 && !(+v.player?.embedWidth >= +v.player?.embedHeight) };
const toOption = v => ({ id: v.id, title: v.snippet.title, channel: v.snippet.channelTitle || "", channelId: v.snippet.channelId || "", thumb: v.snippet.thumbnails?.medium?.url || "", date: v.snippet.publishedAt || "", sec: seconds(v.contentDetails?.duration), views: Number(v.statistics?.viewCount) || 0, short: isShort(v) });

// Los títulos se leen siempre de «videos»: los de «search» llegan con &amp; y similares.
export async function details(yt, ids){
  const found = new Map(), list = [...new Set(ids)].filter(Boolean);
  for (let n = 0; n < list.length; n += 50) for (const v of (await yt("videos", { part: "snippet,contentDetails,player,statistics", id: list.slice(n, n + 50).join(","), maxHeight: 720, maxWidth: 720, fields: FIELDS })).items || []) found.set(v.id, toOption(v));
  return list.map(id => found.get(id)).filter(Boolean);
}
// Devuelve {options, sel}: hasta 5 versiones, y la primera de duración normal (ni disco entero ni fragmento).
export async function findSong(yt, q){
  const id = videoIdFrom(q);
  const options = await details(yt, id ? [id] : ((await yt("search", { part: "snippet", type: "video", maxResults: 5, q, fields: "items/id/videoId" })).items || []).map(i => i.id?.videoId));
  return { options, sel: Math.max(0, options.findIndex(o => o.sec >= 90 && o.sec <= 600)) };
}
/* want: {queries, order, days, lang, channels}. La primera vez hace todas las búsquedas; con state, una más cada vez.
   Devuelve {options, state}; state = null cuando ya no hay más. */
export async function searchShorts(yt, want, state = null, { skip = new Set(), now = Date.now() } = {}){
  const s = state ? { ...state, next: [...state.next] } : { next: want.queries.map(() => ""), turn: 0 };
  let jobs = want.queries.map((q, i) => i);
  if (state){ const open = jobs.filter(i => s.next[i]), i = open.find(i => i >= s.turn) ?? open[0]; if (i === undefined) return { options: [], state: null }; jobs = [i]; s.turn = i + 1 }
  // La fecha se redondea al día: si cambiara a cada segundo, no se aprovecharía lo que el servidor tiene guardado.
  const after = want.days ? new Date(Math.floor(now / 864e5 - want.days) * 864e5).toISOString() : "", pages = [];
  for (const i of jobs){
    try {
      const j = await yt("search", { part: "snippet", type: "video", videoDuration: "short", videoEmbeddable: true, maxResults: 50, q: want.queries[i] + " #shorts", order: want.order || "relevance", fields: "nextPageToken,items/id/videoId",
        ...(after && { publishedAfter: after }), ...(want.lang && { relevanceLanguage: want.lang }), ...(state && { pageToken: state.next[i] }) });
      s.next[i] = j.nextPageToken || ""; pages.push((j.items || []).map(x => x.id?.videoId));
    } catch (e){ if (!pages.length) throw e; break } // con lo que ya hay se puede hacer la lista
  }
  // Se alternan los resultados de cada búsqueda para que todas estén representadas.
  const origin = new Map(); pages.forEach((ids, k) => ids.forEach(id => { if (!origin.has(id)) origin.set(id, want.queries[jobs[k]]) })); // para saber qué búsqueda da buenos vídeos
  const mixed = Array.from({ length: Math.max(0, ...pages.map(p => p.length)) }, (_, n) => pages.map(p => p[n])).flat().filter(id => id && !skip.has(id));
  let options = (await details(yt, mixed)).filter(o => o.short).map(o => ({ ...o, by: origin.get(o.id) }));
  const names = (want.channels || []).map(plain).filter(Boolean), own = options.filter(o => names.some(n => plain(o.channel).includes(n)));
  if (own.length) options = own;
  return { options, state: s.next.some(Boolean) ? s : null };
}
