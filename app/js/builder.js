// Crea listas y las va guardando. Solo una a la vez. Las pantallas miran builder.state y llaman a build, paste, more y stop.
import { docs, prefs } from "./session.js";
import { api, ask, yt } from "./api.js";
import { buildList, rank } from "./core/planner.js";
import { details, findSong, searchShorts } from "./core/youtube.js";
import { parseSongs, plain } from "./core/text.js";
import { songNames } from "./core/names.js";

let ctl = null, state = null; const listeners = new Set(); // state: null o {step, id}. id: la lista que está creciendo; null mientras no exista
const set = s => { state = s; for (const f of listeners) f(s) };
export const builder = { get state(){ return state }, subscribe(f){ listeners.add(f); return () => listeners.delete(f) } };
export const stop = () => ctl?.abort();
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
function rememberRequest(text, minutes){ const id = plain(text).slice(0, 80), old = docs.get("request", id); docs.put("request", id, { text, minutes, n: (old?.n || 0) + 1 }) }

/* Devuelve el id de la lista. onFirst(id): en las listas de canciones se llama en cuanto hay una que ya puede sonar.
   Errores: AbortError si se ha parado; AIError o ApiError con un message listo para enseñar. */
export const build = (text, minutes, { onFirst = () => {} } = {}) => busy(async (signal, tell) => {
  const id = crypto.randomUUID(), rows = [], base = { name: text.slice(0, 80), type: "songs", request: text, minutes, created: Date.now(), want: null, more: null, youtube: null };
  const l = await buildList({ ask: r => ask(r, signal), yt }, text, await context(minutes), (kind, d) => {
    if (kind === "step") return tell(d);
    rows.push(row(d)); if (rows.length === 1 || rows.length % 4 === 0) docs.put("list", id, { ...base, items: [...rows] }); if (rows.length === 1){ tell(state.step, id); onFirst(id) }
  }, signal).catch(e => { if (rows.length && e.name === "AbortError") return null; throw e }); // si se para a mitad, se guarda lo que haya
  docs.put("list", id, l ? { ...base, name: l.name, type: l.kind, minutes: l.minutes, want: l.want, more: l.more, items: unique([...l.items, ...l.dropped].map(row)), warn: l.warn } : { ...base, items: unique(rows) });
  rememberRequest(text, minutes); return id;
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
