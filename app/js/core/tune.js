// Habituales: listas que se repiten con las mismas búsquedas. Aquí, lo que no depende de la pantalla ni de los datos guardados.
import { TUNE, TUNE_SHAPE } from "./prompts.js";
import { AIError } from "./reply.js";
import { langText } from "./taste.js";

const TITLES = 6; // por grupo: bastan para ver el patrón y no encarecen la petición
const GROUPS = [["liked", v => v === 2], ["finished", v => v === 1], ["skipped early", v => v === -1], ["disliked", v => v === -2]];

// Tres búsquedas como mucho, sin repetir y sin signos que YouTube interpretaría.
export const cleanSearches = list => [...new Set((Array.isArray(list) ? list : []).map(q => String(q).replace(/[#"«»]/g, "").replace(/\s+/g, " ").trim().slice(0, 100)).filter(Boolean))].slice(0, 3);

const videoOf = row => row.options[row.sel] || row.options[0];

/* Lo que ha dado cada búsqueda en las pasadas anteriores, para saber cuál sirve.
   lists: las listas que han salido de esta habitual. voteOf(id): 2, 1, 0, -1, -2, o undefined si no se ha llegado a oír. */
export function evidence(queries, lists, voteOf){
  const rows = lists.flatMap(l => l.items);
  return queries.map((query, n) => {
    const mine = rows.filter(r => videoOf(r).by === query), vote = r => voteOf(videoOf(r).id);
    const groups = [...GROUPS.map(([name, is]) => [name, mine.filter(r => is(vote(r)))]), ["discarded before reaching the person", mine.filter(r => !r.on && !vote(r))]];
    const lines = groups.filter(([, g]) => g.length).map(([name, g]) => `   ${name} (${g.length}): ${g.slice(0, TITLES).map(r => videoOf(r).title.slice(0, 90)).join(" / ")}`);
    return [`${n + 1}. "${query}": ${mine.length} videos, ${mine.filter(r => r.on).length} still in the lists`, ...lines].join("\n");
  }).join("\n");
}

// Pide al modelo unas búsquedas mejores. Devuelve {searches, why, same}: same si no ha cambiado ninguna.
export async function tune(ask, { model, langs, request, queries, lists, voteOf }){
  const { data } = await ask({ model, system: TUNE, name: "tune", schema: TUNE_SHAPE, text: `Request: ${request}${langText(langs)}\n\nCurrent searches and what they have brought so far:\n${evidence(queries, lists, voteOf)}` });
  const searches = cleanSearches(data?.searches);
  if (!searches.length) throw new AIError("format", "El modelo no ha devuelto búsquedas válidas. Prueba otra vez.");
  return { searches, why: String(data.why || "").slice(0, 300), same: searches.join("|") === queries.join("|") };
}
