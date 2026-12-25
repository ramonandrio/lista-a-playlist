// Crea listas y las va guardando. Solo una a la vez. Las pantallas miran builder.state y llaman a build, rerun, paste, more y stop.
import { docs, prefs } from "./session.js";
import { api, ask, yt } from "./api.js";
import { buildList, rank } from "./core/planner.js";
import { details, findSong, searchShorts } from "./core/youtube.js";
import { parseSongs, plain } from "./core/text.js";
import { songNames } from "./core/names.js";
import { tune } from "./core/tune.js";
import { spent } from "./cost.js";

let ctl = null, state = null; const listeners = new Set(); // state: null o {step, id}. id: la lista que está creciendo; null mientras no exista
const set = s => { state = s; for (const f of listeners) f(s) };
export const builder = { get state(){ return state }, subscribe(f){ listeners.add(f); return () => listeners.delete(f) } };
export const stop = () => ctl?.abort();
// Pregunta al modelo y va sumando lo que cuesta, para poder decir el precio de verdad.
const metered = signal => { const m = { total: 0, ask: async r => { const reply = await ask(r, signal); m.total += reply.cost; return reply } }; return m };
export async function context(minutes){
  const p = prefs(), ctx = { taste: docs.list("taste").map(d => ({ id: d.id, ...d.data })), note: p.note, langs: p.langs, model: p.model, minutes, now: Date.now() };
  if (docs.list("source").some(s => s.data.on !== false)) ctx.fresh = (await api("/api/fresh?days=14").catch(() => null))?.options; // etapa 2: lo nuevo de sus canales, sin gastar búsquedas
  return ctx;
}
const row = i => ({ key: i.options[i.sel].id, q: i.q, options: i.options, sel: i.sel, on: i.on });
const unique = rows => rows.filter((r, n) => rows.findIndex(x => x.key === r.key) === n);
async function busy(f){
  if (ctl) throw new Error("Ya se está preparando una lista.");
  ctl = new AbortController(); set({ step: "", id: null });
  try { return await f(ctl.signal, (step, id = state.id) => set({ step, id })) } finally { ctl = null; set(null) }
}
export const habitualId = text => plain(text).slice(0, 80); // la misma petición, con o sin tildes, es la misma
function rememberRequest(text, minutes){ const id = habitualId(text), old = docs.get("request", id); docs.put("request", id, { ...old, text, minutes, n: (old?.n || 0) + 1 }) }
const finished = (base, l) => ({ ...base, name: l.name, type: l.kind, minutes: l.minutes, want: l.want, sources: l.sources, more: l.more, items: unique([...l.items, ...l.dropped].map(row)), warn: l.warn });

/* Devuelve el id de la lista. onFirst(id): en las listas de canciones se llama en cuanto hay una que ya puede sonar.
   Errores: AbortError si se ha parado; AIError o ApiError con un message listo para enseñar. */
export const build = (text, minutes, { onFirst = () => {} } = {}) => busy(async (signal, tell) => {
  const paid = metered(signal), id = crypto.randomUUID(), rows = [], base = { name: text.slice(0, 80), type: "songs", request: text, minutes, created: Date.now(), want: null, more: null, youtube: null };
  const l = await buildList({ ask: paid.ask, yt }, text, await context(minutes), (kind, d) => {
    if (kind === "step") return tell(d);
    rows.push(row(d)); if (rows.length === 1 || rows.length % 4 === 0) docs.put("list", id, { ...base, items: [...rows] }); if (rows.length === 1){ tell(state.step, id); onFirst(id) }
  }, signal).catch(e => { if (rows.length && e.name === "AbortError") return null; throw e }); // si se para a mitad, se guarda lo que haya
  docs.put("list", id, l ? finished(base, l) : { ...base, items: unique(rows) });
  spent("list", paid.total); rememberRequest(text, minutes); return id;
});
/* ---------- Habituales: repetir una lista con las búsquedas que ya funcionaron ---------- */
const CHEAP = "anthropic/claude-haiku-5.5"; // al repetir solo hay que quitar lo que no pega: basta el modelo más barato
const passes = id => docs.list("list").map(l => l.data).filter(l => l.request && habitualId(l.request) === id);
export const habitualOf = list => list.request ? docs.get("request", habitualId(list.request))?.saved || null : null;
export function keepHabitual(list){
  const id = habitualId(list.request), old = docs.get("request", id) || { text: list.request, minutes: list.minutes, n: 1 };
  docs.put("request", id, { ...old, saved: { name: list.name, minutes: list.minutes || 15, want: list.want, sources: list.sources, last: list.created } });
}
export function dropHabitual(id){ const { saved, ...rest } = docs.get("request", id) || {}; if (saved) docs.put("request", id, rest) }
export function setSearches(id, queries){ const r = docs.get("request", id); if (r?.saved) docs.put("request", id, { ...r, saved: { ...r.saved, want: { ...r.saved.want, queries } } }) }
export function tuneHabitual(id){
  const { text, saved } = docs.get("request", id), { model, langs } = prefs();
  return tune(ask, { model, langs, request: text, queries: saved.want.queries, lists: passes(id), voteOf: v => docs.get("taste", v)?.v });
}
// Devuelve el id de la lista nueva. No gasta la llamada que piensa las búsquedas, y no repite vídeos de pasadas anteriores.
export const rerun = id => busy(async (signal, tell) => {
  const { text, saved } = docs.get("request", id), ctx = await context(saved.minutes), listId = crypto.randomUUID(), paid = metered(signal);
  const sources = !ctx.fresh?.length ? "no" : saved.sources === "only" ? "only" : "mix", plan = { kind: "shorts", name: saved.name, minutes: saved.minutes, message: "", songs: [], want: saved.want, sources };
  const l = await buildList({ ask: paid.ask, yt }, text, { ...ctx, model: CHEAP, plan, skip: passes(id).flatMap(p => p.items.map(i => i.key)) }, (kind, d) => { if (kind === "step") tell(d) }, signal)
    .catch(e => { if (e.code === "empty") e.message = "Hoy no hay nada nuevo de esto. Prueba mañana, o afina sus búsquedas en los tres puntos."; throw e });
  spent("rerun", paid.total);
  docs.put("list", listId, finished({ request: text, created: Date.now(), youtube: null }, l));
  const now = docs.get("request", id); if (now?.saved) docs.put("request", id, { ...now, n: (now.n || 0) + 1, saved: { ...now.saved, last: Date.now() } });
  return listId;
});
export const paste = text => busy(async (signal, tell) => { // canciones o enlaces, uno por línea
  const lines = parseSongs(text), found = [], missing = [];
  for (const q of lines){
    if (signal.aborted) break;
    tell(`Buscando ${found.length + missing.length + 1} de ${lines.length}…`); const r = await findSong(yt, q);
    if (r.options.length) found.push({ key: r.options[r.sel].id, q, ...r, on: true }); else missing.push(q);
  }
  if (!found.length) throw new Error("No he encontrado ninguna de esas canciones.");
  const id = crypto.randomUUID(); docs.put("list", id, { name: songNames(found)[0], type: found.every(f => f.options[f.sel].short) ? "shorts" : "songs", request: "", minutes: 0, created: Date.now(), want: null, more: null, youtube: null, items: unique(found), missing });
  return id;
});
export const more = id => busy(async (signal, tell) => { // «Buscar más»: una búsqueda más de la misma petición
  const list = docs.get("list", id); if (!list?.more) return 0;
  tell("Buscando más…", id); const ctx = await context(0), skip = new Set([...list.items.map(i => i.key), ...ctx.taste.map(t => t.id)]), r = await searchShorts(yt, list.want, list.more, { skip });
  tell("Eligiendo…"); const { keep, drop } = r.options.length ? await rank(q => ask(q, signal), r.options, list.request, ctx) : { keep: [], drop: [] }, make = on => o => ({ key: o.id, q: o.title, options: [o], sel: 0, on }), fresh = docs.get("list", id);
  if (fresh) docs.put("list", id, { ...fresh, more: r.state, items: [...fresh.items, ...keep.map(make(true)), ...drop.map(make(false))] });
  return keep.length;
});
// YouTube no permite guardar sus datos más de 30 días: al abrir una lista vieja se vuelven a pedir (no gasta búsquedas). Los vídeos borrados se apartan.
export async function freshen(id, now = Date.now()){
  const list = docs.get("list", id); if (!list || now - (list.checked || list.created) < 25 * 864e5) return false;
  const found = new Map((await details(yt, list.items.flatMap(i => i.options.map(o => o.id)))).map(o => [o.id, o])), same = docs.get("list", id); if (!same) return false;
  docs.put("list", id, { ...same, checked: now, items: same.items.map(i => ({ ...i, options: i.options.map(o => found.has(o.id) ? { ...found.get(o.id), short: o.short } : o), on: i.on && found.has((i.options[i.sel] || i.options[0]).id) })) });
  return true;
}
