// Ajustes: lo que escucha, el uso de hoy y del mes, y la cuenta. Con flecha abre otra pantalla o una hoja; sin flecha, solo informa.
import { api } from "../api.js";
import { docs, prefs, signOut } from "../session.js";
import { h, icon, say, swap } from "./dom.js";
import { sheet } from "./parts.js";

const WARN_AT = .8; // parte del límite a partir de la cual se avisa
const DAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const TWO_CAPS = "Hay dos topes: el de la clave de OpenRouter lo para todo y el del servidor solo para los informativos.";

const money = (amount, digits) => amount.toLocaleString("es-ES", { minimumFractionDigits: digits, maximumFractionDigits: 2 }) + " $";
const hourOf = time => new Date(time).toLocaleTimeString("es-ES", { hour: "numeric", minute: "2-digit" });
const arrow = () => { const s = icon("right"); s.classList.add("go"); return s };

// Los valores llegan del servidor: undefined mientras carga, null si ha fallado.
const searchesText = usage => {
  if (usage === undefined) return "Cargando…";
  if (usage === null) return "No disponible ahora";
  const { used, left, resetAt } = usage.searches;
  return `${used} de ${used + left}. Se renuevan a las ${hourOf(resetAt)}`;
};
const spendingText = usage => {
  if (usage === undefined) return "Cargando…";
  const s = usage?.spending;
  if (s?.month == null) return "No disponible ahora"; // el servidor no siempre tiene el gasto
  if (!s.limit) return money(s.month, 2);
  const spent = `${money(s.month, 2)} de ${money(s.limit, 0)}`;
  return s.month > s.limit * WARN_AT ? `Llevas ${spent} este mes` : spent;
};
const nearLimit = usage => { const s = usage?.spending; return !!s?.limit && s.month > s.limit * WARN_AT };

const sourcesText = () => {
  const n = docs.list("source").length;
  return n ? `Sigues ${n} ${n === 1 ? "canal" : "canales"}` : "No sigues ningún canal";
};
const daysText = days => {
  if (days.length === 7) return "Todos los días";
  if (days.join() === "1,2,3,4,5") return "De lunes a viernes";
  const names = new Intl.ListFormat("es").format(days.map(d => DAYS[d - 1]));
  return names.charAt(0).toUpperCase() + names.slice(1);
};
const morningText = () => {
  const plan = docs.get("schedule", "manana");
  if (!plan?.on || !plan.days?.length) return "Apagado";
  return `${daysText(plan.days)}, a las ${plan.at.replace(/^0/, "")}`;
};
const notePreview = () => { const note = prefs().note.trim(); return note ? note.slice(0, 60) : "Todavía nada. Dile qué te gusta" };

const opener = (title, detail, onclick) => h("button", { type: "button", class: "item", onclick }, h("span", { class: "grow" }, title, detail && h("small", {}, detail)), arrow());
const info = (title, detail, more) => h("div", { class: "item" }, h("span", { class: "grow" }, title, h("small", {}, detail), more && h("small", {}, more)));
const section = (title, rows) => h("div", { class: "set" }, h("h2", {}, title), h("ul", {}, rows.map(r => h("li", {}, r))));

async function leaveDevice(){
  try { await signOut() } catch { say("No hay conexión, así que no se ha salido de este dispositivo. Prueba otra vez.") }
}
function askSignOut(){
  sheet("¿Salir de este dispositivo?", [{ text: "Salir", detail: "Lo guardado aquí se borra. Para volver a entrar hace falta el código.", danger: true, onclick: leaveDevice }]);
}

async function copyAddress(button){
  const label = button.querySelector(".grow");
  try { await navigator.clipboard.writeText(location.origin); label.textContent = "Copiado" }
  catch { label.textContent = "No se ha podido copiar. Selecciona la dirección y cópiala" }
}
function askOtherDevice(){
  const copy = h("button", { type: "button", class: "item", onclick: e => copyAddress(e.currentTarget) }, h("span", { class: "grow" }, "Copiar"));
  sheet("Usar en otro dispositivo", [h("p", { class: "soft" }, location.origin), copy, h("p", { class: "soft" }, "Entra con el mismo código de acceso.")]);
}

export default function settings({ go }){
  const box = h("div");
  let usage, models; // undefined mientras carga; null si ha fallado

  const modelLabel = () => models?.find(m => m.id === prefs().model)?.name || prefs().model;
  const draw = () => swap(box,
    h("div", { class: "top" }, h("h1", {}, "Ajustes")),
    section("Lo que escuchas", [
      opener("Tus gustos", notePreview(), () => go("gustos")),
      opener("Fuentes", sourcesText(), () => go("fuentes")),
      opener("Informativo de la mañana", morningText(), () => go("informativo")),
    ]),
    section("Uso", [info("Búsquedas de hoy", searchesText(usage)), info("Gasto del mes", spendingText(usage), nearLimit(usage) && TWO_CAPS)]),
    section("Cuenta", [
      opener("Modelo", modelLabel(), () => go("modelo")),
      opener("Usar en otro dispositivo", "", askOtherDevice),
      h("a", { class: "item", href: "/diagnostico" }, h("span", { class: "grow" }, "Comprobar los servicios"), arrow()),
      h("button", { type: "button", class: "item", onclick: askSignOut }, h("span", { class: "grow" }, "Salir de este dispositivo")),
    ]));

  // Cada dato llega por su lado: si uno falla, los demás se ven igual.
  api("/api/usage").then(u => { usage = u }, () => { usage = null }).then(draw);
  api("/api/ai/models").then(r => { models = r.data }, () => { models = null }).then(draw);
  draw();

  return {
    title: "Ajustes", tab: "Ajustes", node: box,
    update: kinds => { if (["source", "schedule", "pref"].some(k => kinds.has(k))) draw() },
  };
}
