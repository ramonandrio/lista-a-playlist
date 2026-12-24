// La escala con aguja: elegir la duración (dial) y moverse por un audio (progress).
// El iPhone solo mueve un <input type="range"> si se coge justo el tirador, y tocar otro punto no hace nada. Aquí el dedo lo lleva touchable():
// vale tocar cualquier punto o arrastrar desde cualquier sitio. El <input> sigue ahí para el teclado y VoiceOver.
import { clock, longTime } from "../core/text.js";
import { h } from "./dom.js";
export const STEPS = [5, 8, 12, 15, 20, 30, 45, 60, 90, 120]; // minutos

export function touchable(area, input){
  let from = null, moving = false;
  const set = x => {
    const r = input.getBoundingClientRect(), min = +input.min, max = +input.max, step = +input.step || 1, v = String(min + Math.round((max - min) * Math.min(1, Math.max(0, (x - r.left) / r.width)) / step) * step);
    if (v !== input.value){ input.value = v; input.dispatchEvent(new Event("input", { bubbles: true })) }
  };
  area.style.touchAction = "pan-y"; input.style.pointerEvents = "none"; // deslizar en vertical desplaza la página y no cambia nada
  area.addEventListener("pointerdown", e => { if (e.button || input.disabled) return; from = e.clientX; moving = false; area.setPointerCapture(e.pointerId) });
  area.addEventListener("pointermove", e => { if (from === null || (!moving && Math.abs(e.clientX - from) < 5)) return; moving = true; set(e.clientX) });
  area.addEventListener("pointerup", e => { if (from === null) return; set(e.clientX); from = null; input.dispatchEvent(new Event("change", { bubbles: true })) });
  area.addEventListener("pointercancel", () => { from = null });
  return { get busy(){ return from !== null } };
}
// Duración. onchange(minutos) se llama cada vez que cambia. Con la clase on, la aguja recorre la escala: se está preparando algo.
export function dial(minutes, onchange){
  const n = Math.max(0, STEPS.findLastIndex(s => s <= minutes)), out = h("output", {}), input = h("input", { id: "mins", type: "range", min: 0, max: STEPS.length - 1, step: 1, value: String(n) });
  const show = () => { const t = longTime(STEPS[input.value] * 60); out.textContent = t; input.setAttribute("aria-valuetext", t) };
  const scale = h("div", { class: "scale" }, input, h("div", { class: "marks", "aria-hidden": "true" }, STEPS.map(s => h("span", {}, String(s)))));
  touchable(scale, input); input.addEventListener("input", () => { show(); onchange(STEPS[input.value]) }); show();
  return h("div", { class: "dial" }, h("header", {}, h("label", { for: "mins" }, "Duración"), out), scale);
}
// Avance de un audio. onseek(segundos) se llama al soltar. set({at, length, starts}): starts son los segundos en que empieza cada capítulo.
export function progress(onseek){
  const input = h("input", { type: "range", min: 0, max: 1, step: 1, value: "0", "aria-label": "Avance" }), ticks = h("div", { class: "ticks", "aria-hidden": "true" }), now = h("span"), total = h("span"), band = h("div", { class: "band" }, ticks, input);
  const show = () => { now.textContent = clock(input.value); total.textContent = clock(input.max); input.setAttribute("aria-valuetext", `${clock(input.value)} de ${clock(input.max)}`) }, finger = touchable(band, input);
  let drawn = ""; input.addEventListener("input", show); input.addEventListener("change", () => onseek(Number(input.value))); show();
  return { node: h("div", { class: "progress" }, band, h("div", { class: "times where" }, now, total)), set({ at = 0, length = 0, starts = [] }){
    if (finger.busy || !length) return; input.max = String(Math.round(length)); input.value = String(Math.floor(at)); show(); // mientras se arrastra, manda el dedo
    const key = starts.join() + input.max; if (key !== drawn){ drawn = key; ticks.replaceChildren(...starts.map(s => h("i", { style: { left: s / length * 100 + "%" } }))) }
  } };
}
