// Piezas que comparten las pantallas. No leen ni guardan datos: reciben lo que necesitan y avisan con funciones.
import { ago, clock } from "../core/text.js";
import { h, iconButton } from "./dom.js";

// Selector de dos o tres opciones. label es el nombre del grupo; options, [[valor, texto]…].
export function segment(label, options, value, onchange){
  const press = chosen => { for (const b of box.children) b.setAttribute("aria-pressed", b === chosen) };
  const button = ([v, text]) => h("button", {
    type: "button", "aria-pressed": v === value, "data-key": "seg-" + v,
    onclick: e => { press(e.currentTarget); onchange(v) },
  }, text);
  const box = h("div", { class: "seg", role: "group", "aria-label": label }, options.map(button));
  return box;
}

// La miniatura de una versión. Las canciones son vídeos apaisados y llevan la miniatura ancha.
export const thumb = version => h("div", { class: version.short ? "thumb" : "thumb wide" },
  h("img", { src: version.thumb, alt: "", loading: "lazy" }));

const details = (version, vote, follows) =>
  [[version.channel, ago(version.date), clock(version.sec)].filter(Boolean).join(", "), vote === 2 && "Te gusta", follows && "Lo sigues"].filter(Boolean).join(". ");

// Una fila de una lista: tocarla la reproduce; los tres puntos, si se pide onMore, abren lo demás.
export function listRow(row, { onOpen, onMore, vote, now, follows } = {}){
  const version = row.options[row.sel] || row.options[0];
  const open = h("button", { class: "open", type: "button", "aria-current": now ? "true" : null, "data-key": "open-" + row.key, onclick: onOpen },
    thumb(version),
    h("div", {}, h("div", { class: "name clamp2" }, version.title), h("div", { class: "meta" }, details(version, vote, follows))));
  const more = onMore && iconButton("more", "Opciones: " + version.title, { "data-key": "more-" + row.key, onclick: onMore });
  return h("li", { class: now ? "now" : null }, open, more);
}

const dialog = () => document.getElementById("sheet");
const closeSheet = () => dialog()?.close();

// El fondo oscuro y el relleno de la hoja dan el mismo target: hay que mirar dónde ha caído el toque.
function closeIfOutside(e){
  if (e.target !== e.currentTarget) return;
  const r = e.currentTarget.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeSheet();
}

// Una opción es un botón o, si lleva href, un enlace a otra pestaña. Siempre se cierra la hoja antes de hacer nada.
function sheetItem({ text, detail, danger, soft, href, onclick }){
  const label = h("span", { class: "grow" + (danger ? " bad" : soft ? " soft" : "") }, text, detail && h("small", {}, detail));
  const run = () => { closeSheet(); onclick?.() };
  return href
    ? h("a", { class: "item", href, target: "_blank", rel: "noopener", onclick: run }, label)
    : h("button", { class: "item", type: "button", onclick: run }, label);
}

// La hoja de opciones. Usa siempre el mismo <dialog id="sheet">. options: objetos, nodos o null. La última es «Cerrar».
export function sheet(title, options){
  const d = dialog();
  const items = [...options, { text: "Cerrar", soft: true }].filter(Boolean);
  d.setAttribute("aria-label", title);
  d.replaceChildren(
    h("h2", { class: "clamp1", tabindex: "-1", autofocus: true }, title), // recibe el foco: si lo recibiera un campo, el iPhone sacaría el teclado
    h("ul", {}, items.map(o => h("li", {}, o instanceof Node ? o : sheetItem(o)))));
  d.onclick = closeIfOutside;
  addEventListener("hashchange", closeSheet); // «atrás» no debe dejar la hoja encima de otra pantalla; repetirlo no lo duplica
  if (!d.open) d.showModal();
}
