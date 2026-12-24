// Biblioteca: listas y programas, agrupados por cuándo se crearon. Cada fila dice qué día es, cuánto dura y por dónde va.
import { docs } from "../session.js";
import { chosen, playback } from "../playback.js";
import { longTime } from "../core/text.js";
import { h, swap } from "./dom.js";
import { segment } from "./parts.js";

const GROUPS = ["Hoy", "Esta semana", "Este mes", "Antes"];
const DAY_MS = 864e5;
const WORDS = { songs: ["canción", "canciones"], shorts: ["vídeo", "vídeos"] };
const FILTERS = [["all", "Todo"], ["list", "Listas"], ["program", "Programas"]];
const POLL = 4000; // cada cuánto se mira un programa que se está preparando

let filter = "all"; // lo elegido se recuerda mientras la web esté abierta

const startOfDay = time => { const d = new Date(time); d.setHours(0, 0, 0, 0); return d };
// Cuenta días de calendario, no horas: una lista de anoche es de ayer aunque haya pasado menos de 24 horas.
const daysSince = (time, now) => Math.round((startOfDay(now) - startOfDay(time)) / DAY_MS);
const sameMonth = (a, b) => new Date(a).getMonth() === new Date(b).getMonth() && new Date(a).getFullYear() === new Date(b).getFullYear();
const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);

function groupOf(created, now){
  const days = daysSince(created, now);
  if (days <= 0) return "Hoy";
  if (days < 7) return "Esta semana";
  return sameMonth(created, now) ? "Este mes" : "Antes";
}

// «Hoy», el nombre del día si es de esta semana, o la fecha. Así se distinguen las listas que se llaman igual.
function dayName(created, now){
  const days = daysSince(created, now);
  if (days <= 0) return "Hoy";
  if (days < 7) return capitalize(new Date(created).toLocaleDateString("es", { weekday: "long" }));
  const otherYear = new Date(created).getFullYear() !== new Date(now).getFullYear();
  return new Date(created).toLocaleDateString("es", { day: "numeric", month: "short", year: otherYear ? "numeric" : undefined });
}

// «15 vídeos, 14 min». Solo cuenta lo que sigue activo: lo apartado no suena.
function totals(list){
  const active = list.items.filter(i => i.on), seconds = active.reduce((sum, i) => sum + (chosen(i).sec || 0), 0);
  const [one, many] = WORDS[list.type] || WORDS.shorts;
  return `${active.length} ${active.length === 1 ? one : many}, ${longTime(seconds)}`;
}

// «vas por el 3», o «escuchada». El número cuenta solo los apartados activos, igual que el reproductor.
function progress(list, play){
  if (!play) return "";
  if (play.done) return "escuchada";
  const place = list.items.filter(i => i.on).findIndex(i => i.key === play.key) + 1;
  return place ? `vas por el ${place}` : "";
}

// «Programa, 12 min, quedan 9». Mientras no está hecho, solo cómo va.
function programDetail(program, play){
  if (program.state === "working") return "Programa, se está preparando";
  if (program.state === "failed") return "Programa, no se ha podido preparar";
  const detail = `Programa, ${longTime(program.seconds)}`;
  if (!play) return detail;
  if (play.done) return detail + ", escuchado";
  return `${detail}, quedan ${Math.max(1, Math.round((program.seconds - play.t) / 60))}`;
}

// Listas y programas con la misma forma, para poder mezclarlos por fecha.
function entries(){
  const lists = docs.list("list").map(({ id, data }) => ({
    type: "list", id, created: data.created, name: data.name,
    detail: [totals(data), progress(data, docs.get("play", id))].filter(Boolean).join(", "),
  }));
  const programs = docs.list("program").map(({ id, at, data }) => ({
    type: "program", id, created: data.createdAt || at, name: data.title || data.request,
    detail: programDetail(data, docs.get("play", id)),
  }));
  return [...lists, ...programs].sort((a, b) => b.created - a.created);
}

function row({ type, id, created, name, detail }, go, now){
  const playing = playback.now?.type === type && playback.now.id === id;
  const to = (type === "list" ? "lista/" : "programa/") + id;
  return h("li", { class: playing ? "now" : null },
    h("button", { type: "button", class: "open", "data-key": "open-" + id, "aria-current": playing ? "true" : null, onclick: () => go(to) },
      h("div", {}, h("div", { class: "name clamp2" }, name), h("div", { class: "meta" }, `${dayName(created, now)}. ${detail}`))));
}

// Cada grupo es un título con su línea y, debajo, sus filas. tight: bajo el selector, el primero no añade aire.
function groupNodes(items, go, now, tight){
  const groups = GROUPS.map(name => ({ name, group: items.filter(({ created }) => groupOf(created, now) === name) })).filter(g => g.group.length);
  return groups.flatMap(({ name, group }, n) => [
    h("div", { class: "section", style: tight && !n ? { paddingTop: "0" } : null }, h("h2", {}, name)),
    h("ul", { class: "rows" }, group.map(item => row(item, go, now))),
  ]);
}

// El selector solo tiene sentido si hay programas.
function shelf(all, go, now, choose){
  const mixed = all.some(e => e.type === "program");
  const shown = mixed && filter !== "all" ? all.filter(e => e.type === filter) : all;
  return [
    mixed && h("div", { class: "lead" }, segment("Qué ver", FILTERS, filter, choose)),
    shown.length ? groupNodes(shown, go, now, mixed) : h("p", { class: "note" }, "Todavía no hay listas."),
  ];
}

function emptyNode(go){
  return h("div", { class: "empty" }, h("p", { class: "soft" }, "Aquí se guarda todo lo que pides."), h("button", { type: "button", class: "btn", onclick: () => go("") }, "Ir a Inicio"));
}

export default function library({ go }){
  const box = h("div");
  const choose = value => { filter = value; draw() };
  const draw = () => {
    const all = entries(), now = Date.now();
    swap(box, h("div", { class: "top" }, h("h1", {}, "Biblioteca")), all.length ? shelf(all, go, now, choose) : emptyNode(go));
  };
  draw();
  // Al cambiar lo que suena cambia la fila marcada, y al avanzar cambia el «vas por el».
  const unlisten = playback.subscribe(draw);
  const poll = setInterval(() => { if (docs.list("program").some(p => p.data.state === "working")) docs.sync().catch(() => {}) }, POLL);
  return {
    title: "Biblioteca", tab: "Biblioteca", node: box,
    update: kinds => { if (["list", "play", "program"].some(k => kinds.has(k))) draw() },
    leave(){ unlisten(); clearInterval(poll) },
  };
}
