// Modelo: el que escribe los textos. Solo salen los que sirven para esto; los recomendados, arriba.
import { api } from "../api.js";
import { plain } from "../core/text.js";
import { prefs, setPrefs } from "../session.js";
import { h, iconButton, swap } from "./dom.js";

const RECOMMENDED = ["anthropic/claude-opus-5.6", "anthropic/claude-sonnet-5.6", "anthropic/claude-haiku-5.5"];
const PER_MILLION = 1e6; // OpenRouter da el precio por token; aquí se enseña por millón, como en su web

// Sirven los que devuelven texto y entienden la respuesta con formato fijo que pide la app.
const usable = m => (m.supported_parameters || []).includes("structured_outputs") && (m.architecture?.output_modalities || []).includes("text");
// El filtro ignora mayúsculas, tildes y signos: «opus 5.6» encuentra «claude-opus-5.6».
const matches = (m, query) => !query.trim() || plain(m.name + m.id).includes(plain(query));
const price = perToken => perToken == null ? "precio sin datos" : (Number(perToken) * PER_MILLION).toLocaleString("es-ES", { maximumFractionDigits: 2 }) + " $";

function modelRow(m, chosen, onPick){
  const picked = m.id === chosen, pricing = m.pricing || {};
  return h("li", {},
    h("button", { type: "button", class: "item", "aria-pressed": picked, "data-key": "m-" + m.id, onclick: () => onPick(m.id) },
      h("span", { class: "grow" }, m.name || m.id, h("small", {}, `Entrada ${price(pricing.prompt)} · Salida ${price(pricing.completion)} por millón de tokens`)),
      picked && h("span", { class: "soft" }, "Elegido")));
}

function group(title, models, chosen, onPick){
  return h("div", { class: "set" }, h("h2", {}, title), h("ul", {}, models.map(m => modelRow(m, chosen, onPick))));
}

export default function model({ go }){
  let models; // undefined mientras carga; null si ha fallado
  let query = "";
  const list = h("div");

  // Elegir vuelve a Ajustes: es la última decisión de esta pantalla.
  const pick = id => { setPrefs({ model: id }); go("ajustes") };

  const drawList = () => {
    if (models === undefined) return swap(list, h("p", { class: "note" }, "Cargando modelos…"));
    if (models === null) return swap(list, h("div", { class: "section" }, h("p", { class: "bad" }, "No se han podido cargar los modelos. Comprueba la conexión."), h("button", { type: "button", class: "btn", onclick: load }, "Probar otra vez")));
    const shown = models.filter(m => matches(m, query));
    if (!shown.length) return swap(list, h("p", { class: "note" }, "Ningún modelo tiene ese nombre."));
    const recommended = RECOMMENDED.map(id => shown.find(m => m.id === id)).filter(Boolean);
    const others = shown.filter(m => !RECOMMENDED.includes(m.id));
    swap(list,
      recommended.length ? group("Recomendados", recommended, prefs().model, pick) : null,
      others.length ? group("Los demás", others, prefs().model, pick) : null);
  };

  async function load(){
    models = undefined; drawList();
    try { models = (await api("/api/ai/models")).data.filter(usable) }
    catch { models = null }
    drawList();
  }

  // El campo nunca se redibuja: solo cambia la lista de abajo.
  const search = h("input", { type: "search", "aria-label": "Buscar por nombre", oninput: e => { query = e.target.value; drawList() } });
  load();
  return {
    title: "Modelo", tab: "Ajustes",
    node: h("div", {},
      h("div", { class: "top" }, iconButton("left", "Volver a Ajustes", { onclick: () => go("ajustes") }), h("h1", {}, "Modelo")),
      h("div", { class: "lead" }, h("label", { class: "field" }, "Buscar por nombre", search)),
      list),
  };
}
