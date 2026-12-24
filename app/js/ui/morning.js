// Informativo de la mañana (etapa 3.1 y 3.2). Todo se guarda en un solo documento: schedule/manana.
// El servidor escribe last y problem; al guardar se conservan.
import { docs } from "../session.js";
import { api } from "../api.js";
import { nextRun } from "../core/schedule.js";
import { longTime } from "../core/text.js";
import { h, iconButton, say, swap } from "./dom.js";
import { segment } from "./parts.js";

const DEFAULT = { on: false, request: "", at: "07:30", days: [1, 2, 3, 4, 5], minutes: 8, format: "solo" };
const EXAMPLE = "Novedades de IA y lo nuevo de mis canales";
const DAY_NAMES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const DAY_LETTERS = ["L", "M", "X", "J", "V", "S", "D"];
const MINUTES = [5, 8, 12, 20];
const EARLIEST = "05:00", SAVE_DELAY = 300, POLL = 4000;
const COST_PER_RUN = 0.4; // dólares, unos 40 céntimos por informativo
const WEEKS_PER_MONTH = 52 / 12;

const note = () => h("p", { class: "bad", role: "status", hidden: true });
const tell = (el, text) => { el.textContent = text; el.hidden = !text };
const current = () => ({ ...DEFAULT, ...docs.get("schedule", "manana") });
const save = change => docs.put("schedule", "manana", { ...current(), ...change });
const latestMorning = () => docs.list("program").find(d => d.data.show === "manana");
const clockText = at => { const [h, m] = at.split(":"); return `${Number(h)}:${m}` };
const monthlyCost = days => Math.round(COST_PER_RUN * days.length * WEEKS_PER_MONTH);

// Lo que sale junto al interruptor: cuándo es el próximo, o por qué no hay ninguno.
function nextSentence(plan){
  if (!plan.on) return "Apagado. No prepara ningún informativo";
  if (!plan.days.length) return "Ningún día elegido: no prepara ninguno";
  const run = nextRun(plan);
  if (!run) return "";
  const when = run.ahead === 0 ? "hoy" : run.ahead === 1 ? "mañana" : `el ${DAY_NAMES[run.weekday - 1].toLowerCase()}`;
  return `El próximo, ${when} a las ${clockText(plan.at)}. Unos 40 céntimos cada uno, unos ${monthlyCost(plan.days)} $ al mes.`;
}

function statusText(p){
  if (p.state === "working") return p.stage || "Preparando…";
  if (p.state === "failed") return p.error || "No se ha podido preparar.";
  return `Listo. Dura ${longTime(p.seconds || 0)}`;
}

// Un campo que se escribe no se redibuja: solo se rellena si no tiene el foco.
function setValue(field, value){ if (document.activeElement !== field && field.value !== (value ?? "")) field.value = value ?? "" }

export default function morning({ go }){
  let waiting = null, timer = 0, address = "";

  const problemBox = h("div", { class: "hero", hidden: true }, note());
  const problemLine = problemBox.firstChild;
  const nextLine = h("small");
  const toggle = h("input", { type: "checkbox", role: "switch", class: "switch", "data-key": "on", onchange: onToggle });
  const toggleNote = note();
  const requestField = h("textarea", { rows: 2, placeholder: EXAMPLE, "data-key": "request", oninput: e => saveSoon({ request: e.target.value.trim() }) });
  const timeField = h("input", { type: "time", min: EARLIEST, "data-key": "at", oninput: onTime });
  const timeNote = note();
  const dayBoxes = DAY_NAMES.map((name, i) => h("input", { type: "checkbox", "aria-label": name, "data-key": "day-" + (i + 1), onchange: e => toggleDay(i + 1, e.target.checked) }));
  const minutesBox = h("div"), formatBox = h("div");
  const prepNote = note();
  const prepButton = h("button", { type: "button", class: "btn", onclick: () => prepareNow(prepButton) }, "Preparar uno ahora");
  const programBox = h("div", { class: "hero" });
  const podcastLink = h("a", { class: "link", "data-key": "podcast" }, "Abrir en Podcasts");
  const copyButton = h("button", { type: "button", class: "link", disabled: true, onclick: copyAddress }, "Copiar la dirección");

  // Lo que se escribe espera 300 ms sin tecleo antes de guardarse. Al salir o al pulsar algo, se guarda ya.
  function saveSoon(change){ waiting = { ...waiting, ...change }; clearTimeout(timer); timer = setTimeout(flush, SAVE_DELAY) }
  function flush(){ clearTimeout(timer); if (waiting){ const change = waiting; waiting = null; save(change) } }

  function onToggle(){
    const want = toggle.checked;
    if (want && !requestField.value.trim()){
      toggle.checked = false; tell(toggleNote, "Escribe de qué va antes de encenderlo."); return;
    }
    tell(toggleNote, ""); flush(); save({ on: want });
  }
  function onTime(){
    const value = timeField.value;
    if (!/^\d\d:\d\d$/.test(value)) return; // todavía escribiendo
    if (value < EARLIEST) return tell(timeNote, "No puede ser antes de las 05:00.");
    tell(timeNote, ""); saveSoon({ at: value });
  }
  function toggleDay(day, yes){
    const days = new Set(current().days);
    yes ? days.add(day) : days.delete(day);
    save({ days: [...days].sort((a, b) => a - b) });
  }

  async function prepareNow(button){
    tell(prepNote, "");
    if (!(waiting?.request ?? current().request).trim()) return tell(prepNote, "Escribe de qué va antes de preparar uno.");
    flush(); button.disabled = true;
    try {
      await docs.sync();
      await api("/api/morning", { method: "POST" });
      await docs.sync();
    } catch (e){ tell(prepNote, e.message) }
    finally { button.disabled = false; draw() }
  }
  async function copyAddress(){
    try { await navigator.clipboard.writeText(address); say("Dirección copiada") }
    catch { say("No se ha podido copiar. Usa los pasos de abajo.") }
  }

  function drawProgram(){
    const doc = latestMorning();
    programBox.hidden = !doc;
    swap(programBox, doc && [
      h("p", {}, doc.data.title),
      h("p", { class: "soft", role: "status" }, statusText(doc.data)),
      h("a", { class: "link", href: "#/programa/" + doc.id }, "Abrir el informativo")]);
  }

  function draw(){
    const plan = current();
    setValue(requestField, plan.request); setValue(timeField, plan.at);
    toggle.checked = plan.on === true;
    dayBoxes.forEach((box, i) => { box.checked = plan.days.includes(i + 1) });
    nextLine.textContent = nextSentence(plan);
    swap(minutesBox, segment("Duración", MINUTES.map(m => [m, `${m} min`]), plan.minutes, m => save({ minutes: m })));
    swap(formatBox, segment("Voces", [["solo", "Una voz"], ["duo", "Dos voces"]], plan.format, f => save({ format: f })));
    tell(problemLine, plan.problem || ""); problemBox.hidden = !plan.problem;
    drawProgram();
  }

  api("/api/podcast").then(({ url }) => {
    address = url;
    podcastLink.href = url.replace(/^https?:\/\//, "podcast://"); // la app Podcasts abre la dirección con su propio nombre de protocolo
    copyButton.disabled = false;
  }).catch(() => {});

  // Mientras se prepara uno, se pide el estado cada 4 segundos. Se para al salir.
  const poll = setInterval(() => { if (latestMorning()?.data.state === "working") docs.sync().catch(() => {}) }, POLL);

  const node = h("div", {},
    h("div", { class: "top" }, iconButton("left", "Volver", { onclick: () => history.length > 1 ? history.back() : go("ajustes") }), h("h1", { class: "clamp1" }, "Informativo de la mañana")),
    problemBox,
    h("div", { class: "set", style: { paddingTop: "0" } }, h("ul", {}, h("li", {}, h("label", { class: "item" }, h("span", { class: "grow" }, "Informativo de la mañana", nextLine), toggle)))),
    h("div", { class: "hero" },
      toggleNote,
      h("label", { class: "field" }, "De qué va", requestField),
      h("label", { class: "field" }, "Hora", timeField),
      timeNote,
      h("div", { class: "field" }, "Días", h("div", { class: "days" }, dayBoxes.map((box, i) => h("label", {}, box, h("span", {}, DAY_LETTERS[i]))))),
      minutesBox, formatBox,
      prepButton, prepNote,
    ),
    programBox,
    h("div", { class: "hero" },
      podcastLink,
      copyButton,
      h("details", {}, h("summary", { class: "link" }, "Si el enlace no funciona"),
        h("p", { class: "soft" }, "En la app Podcasts, ve a Biblioteca. Toca los tres puntos de arriba, elige «Seguir un programa por URL» y pega la dirección copiada.")),
      h("p", { class: "soft" }, "La dirección es privada: quien la tenga puede oír el informativo. No la compartas.")));

  draw();
  return {
    title: "Informativo de la mañana",
    tab: "Ajustes",
    node,
    update: kinds => { if (kinds.has("schedule") || kinds.has("program")) draw() },
    leave(){ flush(); clearInterval(poll) },
  };
}
