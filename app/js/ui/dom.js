// Ayudas mínimas para crear pantallas sin librerías.
// h("button", {class: "btn", onclick: f, "aria-pressed": true}, "Texto", otroNodo). Los hijos null o false se ignoran; el texto nunca se interpreta como HTML.
export function h(tag, props = {}, ...kids){
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)){
    if (v == null || v === false && !k.startsWith("aria-")) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else if (k === "value" || k === "checked" || k === "disabled" || k === "hidden") e[k] = v;
    else e.setAttribute(k, v === true && !k.startsWith("aria-") ? "" : String(v));
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e;
}
export function icon(name){ // los dibujos están en img/iconos.svg
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use");
  s.setAttribute("class", "i"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "img/iconos.svg#" + name); s.append(u); return s;
}
export const iconButton = (name, label, props = {}) => h("button", { type: "button", class: "ico", "aria-label": label, ...props }, icon(name));
// Cambia el contenido de un contenedor sin perder el foco ni la posición: los elementos que se conservan se reconocen por data-key.
export function swap(box, ...kids){
  const key = box.contains(document.activeElement) ? document.activeElement.dataset.key : null, y = scrollY;
  box.replaceChildren(...kids.flat(9).filter(x => x != null && x !== false));
  if (key) box.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  if (scrollY !== y) scrollTo(0, y);
}
let hide = 0;
// Avisos breves, en el elemento #status (role="status"). action: ["Deshacer", f] añade un botón; con una dirección detrás, ["Abrir", f, href], un enlace a otra pestaña. sticky: se queda hasta el siguiente aviso.
export function say(text, { sticky = false, action } = {}){
  const s = document.getElementById("status"); clearTimeout(hide); s.replaceChildren(text || ""); s.hidden = !text;
  if (text && action){ const [label, run, href] = action; s.append(h(href ? "a" : "button", { ...(href ? { href, target: "_blank", rel: "noopener" } : { type: "button" }), onclick: () => { say(""); run() } }, label)) }
  if (text && !sticky) hide = setTimeout(() => { s.hidden = true }, action ? 10_000 : 7000);
}
