// Habituales: búsquedas guardadas que se repiten con un toque. Su fila en Inicio, su menú y el botón de las listas.
import { docs } from "../session.js";
import { dropHabitual, habitualId, habitualOf, keepHabitual, setSearches, tuneHabitual } from "../builder.js";
import { cleanSearches } from "../core/tune.js";
import { ago, longTime } from "../core/text.js";
import { price } from "../cost.js";
import { h, iconButton, say } from "./dom.js";
import { sheet } from "./parts.js";

const quoted = queries => queries.map(q => `«${q}»`).join(", ");

/* ---------- En una lista ---------- */
// Solo se pueden repetir las listas de shorts: las de canciones ya son siempre las mismas.
export const canRepeat = list => !!list.request && !!list.want?.queries?.length;

export function toggleHabitual(list){
  const id = habitualId(list.request);
  if (habitualOf(list)) return drop(id);
  keepHabitual(list);
  say("Guardada en Habituales, en Inicio.", { action: ["Deshacer", () => dropHabitual(id)] });
}
export const toggleText = list => habitualOf(list) ? "Quitar de Habituales" : "Guardar en Habituales";

function drop(id){
  const before = docs.get("request", id);
  dropHabitual(id);
  say("Quitada de Habituales.", { action: ["Deshacer", () => docs.put("request", id, before)] });
}

/* ---------- El menú ---------- */
// A mano: una búsqueda por línea.
function editSearches(id){
  const { saved } = docs.get("request", id);
  const field = h("textarea", { rows: 3, value: saved.want.queries.join("\n") }), problem = h("p", { class: "bad", role: "status" });
  const save = () => {
    const queries = cleanSearches(field.value.split("\n"));
    if (!queries.length){ problem.textContent = "Escribe al menos una búsqueda."; return }
    setSearches(id, queries);
    document.getElementById("sheet").close();
    say("Búsquedas guardadas.", { action: ["Deshacer", () => setSearches(id, saved.want.queries)] });
  };
  sheet("Cambiar las búsquedas", [h("div", { class: "stack" },
    h("label", { class: "field" }, "Una por línea, tres como mucho", field), problem,
    h("button", { type: "button", class: "btn main", onclick: save }, "Guardar"))]);
}

// Con lo escuchado, saltado y votado. Se enseña antes de cambiar nada.
async function improve(id){
  const { saved } = docs.get("request", id), box = h("div", { class: "stack" }, h("p", { class: "soft", role: "status" }, "Mirando qué ha funcionado…"));
  sheet("Afinar las búsquedas", [box]);
  try {
    const { searches, why, same } = await tuneHabitual(id);
    const use = () => {
      setSearches(id, searches);
      document.getElementById("sheet").close();
      say("Búsquedas afinadas.", { action: ["Deshacer", () => setSearches(id, saved.want.queries)] });
    };
    box.replaceChildren(...[
      h("p", { role: "status" }, why || "Estas son las nuevas."),
      !same && h("p", { class: "soft" }, "Ahora: " + quoted(saved.want.queries)),
      !same && h("p", {}, "Nuevas: " + quoted(searches)),
      !same && h("button", { type: "button", class: "btn main", onclick: use }, "Usar las nuevas"),
    ].filter(Boolean));
  } catch (e){ box.replaceChildren(h("p", { class: "bad", role: "status" }, e.message)) }
}

function menu(id){
  const { saved } = docs.get("request", id);
  sheet(saved.name, [
    { text: "Afinar con lo que has escuchado", detail: "Tu modelo mira qué ha funcionado y propone búsquedas mejores. Cuesta unos céntimos", onclick: () => improve(id) },
    { text: "Cambiar las búsquedas", detail: quoted(saved.want.queries), onclick: () => editSearches(id) },
    { text: "Quitar de Habituales", onclick: () => drop(id) },
  ]);
}

/* ---------- En Inicio ---------- */
function row({ id, data: { saved } }, launch){
  const last = ago(new Date(saved.last).toISOString());
  return h("li", {},
    h("button", { type: "button", class: "open", "data-key": "habitual-" + id, "aria-label": "Repetir: " + saved.name, onclick: () => launch(id) },
      h("div", {}, h("div", { class: "name clamp1" }, saved.name), h("div", { class: "meta" }, `${longTime(saved.minutes * 60)}. Última vez, ${last}. Cuesta ${price("rerun")}`))),
    iconButton("more", "Opciones: " + saved.name, { "data-key": "habitual-more-" + id, onclick: () => menu(id) }));
}
export const habituals = () => docs.list("request").filter(r => r.data.saved);
export function habitualSection(launch){
  const all = habituals();
  return all.length > 0 && [h("div", { class: "section" }, h("h2", {}, "Habituales")), h("ul", { class: "rows" }, all.map(r => row(r, launch)))];
}
