// Une las listas y los programas con los dos reproductores, recuerda por dónde vas y aprende de lo que escuchas o saltas.
// Las pantallas solo leen playback.now y llaman a estas funciones; no tocan los reproductores directamente.
import { docs, prefs, setPrefs } from "./session.js";
import { voice } from "./api.js";
import { merged } from "./core/taste.js";
import { restored, shuffled } from "./core/order.js";
import { spent } from "./cost.js";
import { createAudioPlayer } from "./audio-player.js";
import { createVideoPlayer } from "./video-player.js";

export const chosen = item => item.options[item.sel] || item.options[0]; // la versión elegida de una fila
export const kindOf = data => data?.type === "songs" ? "songs" : "shorts"; // la velocidad, los subtítulos y el tamaño se recuerdan por separado
/* now: null si no suena nada; si no, {type: "list" | "program", id, mode: "video" | "audio", kind, key, quiet, playing, waiting, ended, note, info, at, length}
   quiet: ha empezado solo, al crear una lista; el vídeo se enseña en pequeño para no taparla
   key: la fila que suena (en un programa, su id). waiting: preparándose. note: aviso para enseñar. info: {script, seconds} del resumen */
let now = null, video = null, audio = null, saved = 0;
const listeners = new Set(), ticks = new Set(), backs = new Set();
// null: ya no suena nada. Si no suena nada, un cambio solo avisa: no puede inventarse un «now» vacío.
const change = patch => { now = patch && now ? { ...now, ...patch } : null; for (const f of listeners) f(now) };
// Lo que suena sigue en la cola aunque se aparte, para saber cuál va después.
const items = () => now?.type === "list" ? (docs.get("list", now.id)?.items || []).filter(i => i.on || i.key === now.key) : [];
const episodes = () => {
  if (now?.type === "program"){ const p = docs.get("program", now.id); return p ? [{ key: now.id, title: p.title, artist: "Programa hecho con IA", album: p.title, chapters: p.chapters, load: async () => ({ src: `/api/programs/${now.id}.mp3`, info: null }) }] : [] }
  const album = docs.get("list", now?.id)?.name; return items().map(i => { const o = chosen(i); return { key: i.key, title: o.title, artist: o.channel + ", resumen en español", album, thumb: o.thumb, load: async () => { const made = await voice(o); if (!made.info.cached) spent("voice", made.info.cost); return made } } });
};
const settings = () => ({ rate: prefs().rate[now?.kind || "shorts"], subs: prefs().subs[now?.kind || "shorts"] });
const remember = extra => { if (now) docs.put("play", now.id, { type: now.type, mode: now.mode, key: now.key, t: Math.floor(now.at || 0), done: false, ...extra }) };

export function feel(option, v){ // apunta un gusto; lo que la persona ha dicho manda sobre lo que se deduce
  docs.put("taste", option.id, { t: option.title, c: option.channel, short: !!option.short, v: merged(docs.get("taste", option.id), v) });
}
const feelKey = (key, v) => { const i = items().find(x => x.key === key); if (i) feel(chosen(i), v) };
const events = {
  play: d => { change({ key: d.key, playing: true, waiting: true, ended: false, note: "", info: null, at: 0, length: 0 }); remember() },
  ready: d => change({ waiting: false, playing: true, info: d.info }),
  state: d => { change({ playing: d.playing, waiting: !!d.waiting, ...(d.playing && { note: "" }) }); if (!d.playing) remember() },
  note: d => change({ note: d.text, waiting: false }),
  blocked: () => change({ playing: false, waiting: false, note: "Toca el play para escucharlo." }),
  error: d => change({ playing: false, waiting: d.moving, note: d.message + (d.moving ? " Paso al siguiente." : "") }),
  done: d => feelKey(d.key, 1),
  skip: d => feelKey(d.key, d.seen >= .7 ? 1 : d.seen < .3 ? -1 : 0), // saltarlo enseguida cuenta un poco en contra
  end: () => { change({ playing: false, waiting: false, ended: true, note: now.type === "list" ? "Fin de la lista." : "Fin del programa." }); remember({ done: true, t: 0 }) },
  back: () => { for (const f of backs) f(now) },
  rate: d => setRate(d.rate),
  time: d => { now.at = d.at; now.length = d.length; for (const f of ticks) f(d); if (Math.abs(d.at - saved) > 15){ saved = d.at; remember() } },
};
const on = (e, d) => { if (now) events[e]?.(d) };

// Se llama una sola vez, al abrir la web. slot y sound no pueden cambiar nunca de sitio en la página.
export function setup({ slot, sound }){
  video = createVideoPlayer({ slot, settings, on, queue: () => items().map(i => ({ key: i.key, id: chosen(i).id })) });
  audio = createAudioPlayer({ audio: sound, settings, on, queue: episodes });
}
const player = () => now?.mode === "video" ? video : audio;
/* Empieza o sigue una lista o un programa. Tiene que llamarse desde un clic.
   sin key: sigue por donde iba; si había terminado o es nueva, desde el principio
   quiet: true solo cuando empieza sin que la persona lo haya pedido (al terminar de crear una lista) */
export function start(type, id, { key, mode, restart, quiet = false } = {}){
  let data = docs.get(type, id); if (!data) return;
  const last = restart ? null : docs.get("play", id), halfway = !last?.done && data.items?.some(i => i.on && i.key === last?.key);
  if (data.order && !key && !halfway){ setShuffle(id, true); data = docs.get(type, id) } // en aleatorio, cada vez que empieza lo hace en otro orden
  const rows = type === "list" ? data.items.filter(i => i.on) : [], kind = kindOf(data);
  const how = type === "program" ? "audio" : kind === "songs" ? "video" : mode || prefs().mode;
  const k = type === "program" ? id : key || (halfway ? last.key : rows[0]?.key); if (!k) return;
  if (now && now.mode !== how) player().close(); else if (how === "video") audio.unprime(); // el silencio de prime() ya no hace falta
  if (type === "list" && kind === "shorts" && how !== prefs().mode) setPrefs({ mode: how });
  saved = 0; now = { type, id, mode: how, kind, key: k, quiet, playing: true, waiting: true, note: "", info: null, at: 0, length: 0 };
  player().play(k, { from: type === "program" && !last?.done ? last?.t || 0 : 0 });
}
// prime: en el clic que pide una lista o un programa, para que luego pueda empezar solo. unprime: si al final no se crea.
export const prime = () => { if (!now) audio.prime() }, unprime = () => audio.unprime();
export const loud = () => { if (now?.quiet) change({ quiet: false }) }; // la persona ha ampliado el vídeo
export function close(){ if (!now) return; remember(); video.close(); audio.close(); change(null) }
export const toggle = () => player()?.toggle(), pause = () => player()?.pause(), next = () => player()?.next(), prev = () => player()?.prev(), retry = () => audio.retry();
export const jump = s => { if (now?.mode === "audio") audio.jump(s) }, seek = s => { if (now?.mode === "audio") audio.seek(s) };
export function setRate(rate){ const kind = now?.kind || "shorts"; setPrefs({ rate: { ...prefs().rate, [kind]: rate } }); if (now){ player().refresh(); change({}) } }
export function setSubs(yes){ const kind = now?.kind || "shorts"; setPrefs({ subs: { ...prefs().subs, [kind]: yes } }); if (now?.mode === "video") video.refresh(); change({}) }

export const voteOf = option => { const v = docs.get("taste", option.id)?.v; return Math.abs(v) === 2 ? v : 0 };
// v: 2 o -2. Repetir el mismo voto lo quita. «No me gusta» aparta el vídeo y, si es el que suena, pasa al siguiente.
export function vote(listId, key, v){
  const list = docs.get("list", listId), item = list?.items.find(i => i.key === key); if (!item) return;
  const o = chosen(item), off = voteOf(o) === v;
  if (off) docs.remove("taste", o.id); else docs.put("taste", o.id, { t: o.title, c: o.channel, short: !!o.short, v });
  if (!off && v < 0){ const mine = now?.id === listId && now.key === key; setOn(listId, key, false); if (mine) next() }
  change({}); // para que se actualicen los botones del reproductor
}
export function setOn(listId, key, yes){ const list = docs.get("list", listId); if (list) docs.put("list", listId, { ...list, items: list.items.map(i => i.key === key ? { ...i, on: yes } : i) }) }
// Orden aleatorio: mezcla la lista o la devuelve a su orden. Si está sonando, lo que suena sigue y pasa a ser lo primero.
export function setShuffle(id, yes){
  const list = docs.get("list", id); if (!list) return;
  const { order, ...rest } = list, mine = now?.id === id && !now.ended ? now.key : null;
  docs.put("list", id, yes ? { ...rest, items: shuffled(list.items, mine), order: order || list.items.map(i => i.key) } : { ...rest, items: restored(list.items, order) });
  if (mine && now.mode === "audio") audio.prepare(); // los que van ahora detrás pueden ser otros
}
export const playback = {
  get now(){ return now },
  current(){ const i = items().find(x => x.key === now?.key); return i ? chosen(i) : null },
  place(){ const q = items(), n = q.findIndex(i => i.key === now?.key); return { n: n + 1, of: q.length } },
  subscribe(f){ listeners.add(f); return () => listeners.delete(f) }, // cambia lo que suena o cómo
  onBack(f){ backs.add(f); return () => backs.delete(f) }, // el vídeo se había parado al bloquear el móvil o salir de la web, y ya sigue
  onTime(f){ ticks.add(f); return () => ticks.delete(f) }, // {at, length} varias veces por segundo, solo en audios
};
