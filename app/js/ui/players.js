// Lo que rodea a los dos reproductores: el vídeo (reducido y ampliado) y la barra fina de los audios. Se carga una sola vez.
// Solo dibuja dentro de #player-ui y de #mini. #player y .frame no se tocan más que con clases: si se movieran, el vídeo se cortaría.
import { close, loud, next, playback, prev, retry, setRate, setSubs, toggle, vote, voteOf } from "../playback.js";
import { docs, prefs, setPrefs } from "../session.js";
import { ago } from "../core/text.js";
import { h, icon, iconButton, say, swap } from "./dom.js";
import { dislike, itemMenu, toYouTube } from "./item-menu.js";

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
const player = document.getElementById("player"), ui = document.getElementById("player-ui"), mini = document.getElementById("mini");

/* ---------- Piezas que comparten el vídeo, la barra y el resumen ampliado ---------- */

// playback no marca los fallos. Un resumen que falla es el que se queda parado, con aviso y sin haber llegado a tener texto:
// «Toca el play» y «Fin de la lista» llegan cuando el texto ya está.
export const hasFailed = n => n.type === "list" && n.mode === "audio" && !n.playing && !n.waiting && !!n.note && !n.info;

export function playButton(n){
  // Tras un fallo no hay nada que pausar ni reanudar: el círculo vuelve a intentarlo.
  return iconButton(n.playing ? "pause" : "play", n.playing ? "Pausar" : "Reproducir",
    { class: "ico play" + (n.playing ? " on" : ""), "data-key": "play", onclick: hasFailed(n) ? retry : toggle });
}
export const nextButton = () => iconButton("next", "Siguiente", { "data-key": "next", onclick: next });

// Los cinco de siempre, en el mismo orden en el vídeo y en el resumen.
export function controls(n){
  const option = playback.current(), mine = option ? voteOf(option) : 0;
  const like = iconButton(mine === 2 ? "up-on" : "up", "Me gusta", { "aria-pressed": mine === 2, "data-key": "up", onclick: () => vote(n.id, n.key, 2) });
  const unlike = iconButton(mine === -2 ? "down-on" : "down", "No me gusta", { "aria-pressed": mine === -2, "data-key": "down", onclick: () => dislike(n.id, n.key) });
  return [like, iconButton("prev", "Anterior", { "data-key": "prev", onclick: prev }), playButton(n), nextButton(), unlike];
}

export function tool(text, onclick, props = {}){
  return h("button", { type: "button", class: "tool", "data-key": props["data-key"] || text, onclick, ...props }, text);
}
const rateText = rate => rate.toLocaleString("es-ES") + "×";
// Cada toque pasa a la siguiente: un gesto menos que abrir una lista, y no tapa el vídeo.
export const nextRate = rate => RATES[(RATES.indexOf(rate) + 1) % RATES.length];
export function rateTool(kind, change = setRate){
  const rate = prefs().rate[kind];
  return tool(rateText(rate), () => change(nextRate(rate)), { "data-key": "rate", "aria-label": `Velocidad: ${rateText(rate)}. Toca para cambiarla` });
}
export const moreTool = n => tool("Más", () => itemMenu(n.id, n.key));

export function position(){
  const { n, of } = playback.place();
  return `${n} de ${of}`;
}
// El título entero es el botón que amplía.
function expand(title, detail, onclick, clamp){
  return h("button", { type: "button", class: "expand", "aria-label": "Ampliar: " + title, "data-key": "expand", onclick },
    h("div", { class: clamp }, title), h("div", { class: "where" }, detail, icon("right")));
}

/* ---------- Vídeo ---------- */

const videoTitle = () => playback.current()?.title || "";
function resize(kind, big){
  setPrefs({ big: { ...prefs().big, [kind]: big } });
  if (big) loud();
}
function showList(n){
  resize(n.kind, false);
  const hash = "#/lista/" + n.id;
  if (location.hash !== hash) location.hash = hash;
}
function smallVideo(n){
  return [
    expand(videoTitle(), n.note || position(), () => resize(n.kind, true), "clamp2"),
    h("div", { class: "keys" }, playButton(n), nextButton(), iconButton("close", "Cerrar", { "data-key": "close", onclick: close })),
  ];
}
function bigVideo(n){
  const option = playback.current(), subs = prefs().subs[n.kind];
  const author = [option?.channel, ago(option?.date)].filter(Boolean).join(", ");
  return [
    h("div", { class: "now-info" },
      h("h2", { class: "clamp2" }, videoTitle()),
      h("p", { class: "where" }, [author, n.note || position()].filter(Boolean).join(". "))),
    h("div", { class: "controls" }, controls(n)),
    h("div", { class: "tools" },
      rateTool(n.kind),
      tool("Subtítulos: " + (subs ? "sí" : "no"), () => setSubs(!subs), { "data-key": "subs", "aria-pressed": subs }),
      moreTool(n),
      tool("Ver la lista", () => showList(n))),
  ];
}
function drawVideo(n){
  // quiet: ha empezado solo al crear la lista, y entonces no se tapa la lista
  const big = prefs().big[n.kind] && !n.quiet;
  player.classList.toggle("full", big);
  player.classList.toggle("small", !big);
  document.body.classList.toggle("with-full", big);
  swap(ui, big ? bigVideo(n) : smallVideo(n));
  if (big) document.body.style.setProperty("--free", ui.offsetHeight + "px");
}

// YouTube no permite que una web siga sonando sin verse. Se cuenta la primera vez que pasa con música; los shorts ya tienen su resumen hablado.
let told = false;
function explainStop(n){
  const list = n.kind === "songs" && docs.get("list", n.id); if (!list || told) return;
  told = true;
  const { href, onclick } = toYouTube(list, n.key);
  say("YouTube se para al bloquear el móvil. En su app sigue sonando, con Premium.", { action: ["Seguir allí", onclick, href] });
}

/* ---------- Barra fina de los audios ---------- */

const screenOf = n => n.type === "program" ? "#/programa/" + n.id : "#/sonando";

let chapter = 0; // el capítulo que se está enseñando en la barra
const chapterAt = (program, at) => Math.max(0, program.chapters.findLastIndex(c => c.start <= at + .3));
const chapterTitle = n => docs.get("program", n.id)?.chapters?.[chapter]?.title || "Programa hecho con IA";
function followChapter({ at }){
  const n = playback.now, program = n?.type === "program" && docs.get("program", n.id);
  if (!program || chapterAt(program, at) === chapter) return;
  chapter = chapterAt(program, at); draw();
}
function miniText(n){
  if (n.type === "program") return { title: docs.get("program", n.id)?.title || "Programa", detail: n.note || (n.waiting ? "Preparando el audio…" : chapterTitle(n)) };
  return { title: playback.current()?.title || "", detail: n.note || (n.waiting ? "Preparando el resumen…" : `${position()}, resumen en español`) };
}
function drawMini(n){
  const { title, detail } = miniText(n);
  const line = hasFailed(n) ? h("span", { class: "bad" }, detail) : detail;
  swap(mini, expand(title, line, () => { location.hash = screenOf(n) }, "clamp1"), playButton(n), nextButton());
}

/* ---------- Qué se enseña ---------- */

function draw(){
  const n = playback.now;
  const video = n?.mode === "video";
  const bar = n?.mode === "audio" && ![screenOf(n), "#/coche"].includes(location.hash); // donde ya hay botones grandes, sobraría
  player.hidden = !video;
  mini.hidden = !bar;
  document.body.classList.toggle("with-video", video);
  if (!video) document.body.classList.remove("with-full");
  document.body.classList.toggle("with-mini", bar);
  if (video) drawVideo(n);
  if (bar) drawMini(n);
}

player.classList.add("small");
playback.subscribe(draw);
playback.onTime(followChapter);
playback.onBack(explainStop);
addEventListener("hashchange", draw);
// Quitar un vídeo, deshacer o cambiar el tamaño no pasa por playback, pero sí cambia lo que se lee aquí.
docs.subscribe(kinds => { if (["list", "taste", "pref", "program"].some(k => kinds.has(k))) draw() });
draw();
