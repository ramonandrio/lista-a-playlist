// Inicio: pedir una lista o un programa, seguir por donde ibas, volver a pedir lo de antes y los avisos del informativo.
import { docs, prefs, setPrefs } from "../session.js";
import { api } from "../api.js";
import { build, builder, rerun, stop } from "../builder.js";
import { playback, prime, start, toggle, unprime } from "../playback.js";
import { longTime } from "../core/text.js";
import { h, icon, iconButton, say, swap } from "./dom.js";
import { dial, STEPS } from "./scale.js";
import { segment } from "./parts.js";
import { habitualSection } from "./habitual.js";

const EXAMPLES = ["Novedades de IA, 12 minutos", "Canciones parecidas a Franco Battiato, hora y media"];
const MIC_PROBLEMS = {
  "not-allowed": "No puedo usar el micrófono. Dale permiso en el navegador o escribe la petición.",
  "no-speech": "No he oído nada. Toca el micrófono y vuelve a probar.",
};

const NEWS = "Lo nuevo de mis canales";
const PROGRAM_MAX = 30, POLL = 4000; // minutos como mucho por programa; cada cuánto se mira el informativo en marcha

// Fuera de la pantalla: lo escrito, lo elegido y el último problema sobreviven al cambiar de pantalla.
// asking: ya se ha pedido un programa y no ha contestado; volver a Inicio no debe dejar pedir (y pagar) otro.
let draft = "", problem = "", kind = "list", asking = false, redraw = () => {};
const tell = text => { problem = text; redraw() };

/* ---------- Dictado ---------- */
function dictation(text, onText){
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return {};
  let rec = null;
  const button = iconButton("mic", "Dictar", { "aria-pressed": false, onclick: () => rec ? rec.stop() : listen() });
  function listen(){
    const before = text.value.trim();
    rec = new Recognition();
    rec.lang = "es-ES";
    rec.interimResults = true;
    rec.onresult = e => {
      const said = [...e.results].map(r => r[0].transcript).join("").trim();
      onText(before ? `${before} ${said}` : said);
    };
    rec.onerror = e => { if (e.error !== "aborted") tell(MIC_PROBLEMS[e.error] || "El dictado ha fallado. Escribe la petición.") };
    rec.onend = () => { rec = null; button.setAttribute("aria-pressed", "false") };
    button.setAttribute("aria-pressed", "true");
    rec.start();
  }
  return { button, stop: () => rec?.abort() };
}

/* ---------- Seguir escuchando ---------- */
// El último sin terminar cuya lista o programa siga existiendo. skip: el que ya se enseña arriba.
function pending(skip){
  for (const { id, data: play } of docs.list("play")){
    const item = !play.done && id !== skip && docs.get(play.type, id);
    if (item && (play.type === "list" || item.state === "ready")) return { id, play, item };
  }
  return null;
}

// «3 de 15, quedan 11 min»: en una lista se cuenta por vídeos; en un programa, por capítulos.
function whereIn({ play, item }){
  if (play.type === "program"){
    const chapters = item.chapters || [], n = chapters.findLastIndex(c => c.start <= play.t);
    return `${Math.max(0, n) + 1} de ${chapters.length || 1}, quedan ${longTime(item.seconds - play.t)}`;
  }
  const rows = item.items.filter(i => i.on || i.key === play.key), n = Math.max(0, rows.findIndex(i => i.key === play.key));
  const left = rows.slice(n).reduce((t, i) => t + (i.options[i.sel] || i.options[0]).sec, 0);
  return `${n + 1} de ${rows.length}, quedan ${longTime(left)}`;
}

// Una fila con el círculo: lo que se puede escuchar ya.
function playRow({ type, id, name, detail, label, key }, go){
  const playing = playback.now?.id === id && playback.now.playing;
  const open = () => go((type === "list" ? "lista/" : "programa/") + id);
  const resume = () => {
    if (playback.now?.id !== id) start(type, id);
    else toggle(); // ya es lo que suena: start lo empezaría otra vez
    if (!playing) open();
  };
  return h("div", { class: "resume" },
    h("div", { class: "grow" }, h("div", { class: "clamp1" }, name), h("div", { class: "where" }, detail)),
    h("button", { class: playing ? "ico play on" : "ico play", type: "button", "aria-label": playing ? "Pausar" : label, "data-key": key, onclick: resume }, icon(playing ? "pause" : "play")));
}

function resumeSection(found, go){
  const { id, play, item } = found;
  return h("div", { class: "section" },
    h("h2", {}, "Seguir escuchando"),
    playRow({ type: play.type, id, name: item.name || item.title, detail: whereIn(found), label: "Seguir", key: "resume" }, go));
}

/* ---------- Informativo de la mañana ---------- */
// El día se cuenta en Madrid, como el servidor: el de este aparato puede ser otro.
const madridDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" });
function todayMorning(){
  const today = madridDay.format(Date.now());
  return docs.list("program")
    .filter(p => p.data.show === "manana" && madridDay.format(p.data.createdAt || p.at) === today)
    .sort((a, b) => b.data.createdAt - a.data.createdAt)[0];
}
// Lo que toca avisar arriba. Sin informativo programado, nada.
function morningNews(){
  const plan = docs.get("schedule", "manana");
  if (!plan?.on) return {};
  const today = todayMorning(), heard = today && docs.get("play", today.id)?.done;
  return { problem: plan.problem, today: heard && today.data.state === "ready" ? null : today };
}

const again = (text, key, onclick) => h("button", { class: "again", type: "button", "data-key": key, onclick }, text);

/* ---------- Pantalla ---------- */
export default function home({ go }){
  let minutes = prefs().minutes, here = true, saving = 0;

  const text = h("textarea", { "aria-label": "Tu petición", rows: 2, placeholder: "Novedades de IA explicadas por expertos", value: draft, oninput: () => write(text.value) });
  const mic = dictation(text, value => write(value));
  const scale = dial(minutes, value => {
    minutes = value;
    drawTop();
    clearTimeout(saving);
    saving = setTimeout(() => setPrefs({ minutes: value }), 300);
  });
  const slider = scale.querySelector("input");
  minutes = STEPS[slider.value]; // el dial solo tiene sus pasos: el botón dice lo mismo que la aguja
  const main = h("button", { class: "btn main", type: "button", onclick: () => builder.state ? stop() : run() });
  const kinds = segment("Qué preparar", [["list", "Lista"], ["program", "Programa"]], kind, chooseKind);
  const voices = segment("Voces", [["solo", "Una voz"], ["duo", "Dos voces"]], prefs().format, format => setPrefs({ format }));
  const cost = h("p", { class: "soft" }, "Cuesta unos 40 céntimos y tarda unos minutos");
  // Las dos líneas están siempre en la página, vacías si no hay nada que decir, para que se anuncien al cambiar.
  const bad = h("p", { class: "bad", role: "status" });
  const step = h("p", { class: "soft", role: "status" });
  const paste = h("button", { class: "link", type: "button", onclick: () => go("pegar") }, "O pega una lista de canciones");
  const sections = h("div"), notices = h("div");
  let retryProblem = "", retrying = false;

  function write(value){
    if (text.value !== value) text.value = value;
    draft = value;
    if (problem) tell("");
  }

  function chooseKind(value){
    kind = value;
    tell("");
  }

  function mainLabel(){
    if (builder.state) return "Parar";
    if (kind === "program") return "Preparar programa de " + longTime(Math.min(minutes, PROGRAM_MAX) * 60);
    return "Preparar " + longTime(minutes * 60);
  }

  function drawTop(){
    const busy = builder.state, program = kind === "program";
    main.textContent = mainLabel();
    main.disabled = asking;
    text.disabled = slider.disabled = !!busy;
    if (mic.button) mic.button.disabled = !!busy;
    scale.classList.toggle("on", !!busy);
    kinds.hidden = sections.hidden = notices.hidden = !!busy; // mientras busca, como en la maqueta: solo la caja, la escala y «Parar»
    voices.hidden = cost.hidden = !!busy || !program;
    paste.hidden = !!busy || program;
    step.textContent = busy?.step || "";
    bad.textContent = problem;
  }

  // Rellena la caja (y la duración) con algo pedido antes, sin lanzarlo: gastaría sin querer.
  function fill(value, wanted){
    write(value);
    if (wanted){
      slider.value = String(Math.max(0, STEPS.findLastIndex(s => s <= wanted)));
      slider.dispatchEvent(new Event("input"));
    }
    scrollTo(0, 0);
  }

  /* ---------- Avisos del informativo ---------- */
  async function retry(failedId){
    retrying = true; retryProblem = ""; drawNotices();
    try {
      await docs.sync();
      await api("/api/morning", { method: "POST" });
      docs.remove("program", failedId); // como «Reintentar» en el programa: pide otro y borra el que falló
      await docs.sync();
    } catch (e){ retryProblem = e.message }
    retrying = false; drawNotices();
  }

  function todayNotice({ id, data }){
    if (data.state === "working") return h("p", { class: "note", role: "status" }, data.stage || "Preparando el informativo");
    if (data.state === "failed") return h("div", { class: "note" },
      h("p", { class: "bad", role: "status" }, retryProblem || data.error || "No se ha podido preparar el informativo."),
      h("button", { type: "button", class: "link", "data-key": "retry", disabled: retrying, onclick: () => retry(id) }, "Reintentar"),
      h("span", { class: "soft" }, " Cuesta unos 40 céntimos"));
    return h("div", { class: "aside" }, playRow({ type: "program", id, name: data.title, detail: longTime(data.seconds), label: "Escuchar", key: "morning" }, go));
  }

  function drawNotices(){
    const news = morningNews();
    swap(notices,
      news.problem && h("p", { class: "note", role: "status" }, news.problem),
      news.today && todayNotice(news.today));
  }

  /* ---------- Debajo de la caja ---------- */
  // «Lo nuevo de mis canales» encabeza la lista, si sigue alguno activo.
  function suggestions(texts){
    const follows = docs.list("source").some(s => s.data.on !== false);
    return follows ? [{ id: "news", data: { text: NEWS } }, ...texts.filter(r => r.data.text !== NEWS)] : texts;
  }
  const askAgain = ({ id, data }) => again(data.text, "again-" + id, () => fill(data.text, data.minutes));

  function drawSections(){
    const shown = morningNews().today;
    const found = pending(shown?.data.state === "ready" ? shown.id : null), requests = docs.list("request").filter(r => !r.data.saved).slice(0, 5); // los habituales ya tienen su sitio
    const examples = EXAMPLES.map(text => ({ id: text, data: { text } }));
    // Con algo a medias y sin peticiones anteriores no hay ejemplos: solo lo de sus canales.
    const offered = requests.length ? requests : found ? [] : examples;
    const lines = suggestions(offered);
    swap(sections,
      found && resumeSection(found, go),
      habitualSection(repeat),
      lines.length > 0 && h("div", { class: "section" }, h("h2", {}, requests.length ? "Pedir otra vez" : "Prueba con"), lines.map(askAgain)));
  }
  const drawBelow = () => { drawNotices(); drawSections() };

  async function askProgram(request){
    asking = true; tell("");
    try {
      await docs.sync(); // el servidor elige con sus canales y sus gustos: tienen que estar al día
      const { id } = await api("/api/programs", { method: "POST", body: { request, minutes: Math.min(minutes, PROGRAM_MAX), format: prefs().format } });
      draft = "";
      if (here) go("programa/" + id);
      else say("Tu programa se está preparando.", { action: ["Abrir", () => go("programa/" + id)] });
    } catch (e){ tell(e.message) }
    finally { asking = false; redraw() }
  }

  async function run(){
    const request = text.value.trim();
    if (!request) return tell("Escribe qué te apetece escuchar.");
    mic.stop?.();
    if (kind === "program") return askProgram(request); // tarda minutos: no hay nada que dejar preparado para que suene solo
    if (await launch(onFirst => build(request, minutes, { onFirst }))) draft = "";
  }

  // Repite una habitual. Se sube la página para que se vea la aguja trabajando.
  function repeat(id){
    scrollTo(0, 0);
    return launch(() => rerun(id));
  }

  // Prepara una lista y la pone a sonar. make(onFirst) → id. Hay que llamarla dentro del clic. Devuelve si ha salido bien.
  async function launch(make){
    prime(); // sin esto, el iPhone no deja que suene solo después
    tell("");
    let shown = false;
    const show = id => {
      shown = true;
      if (!here){ unprime(); return say("Tu lista ya está.", { action: ["Abrir", () => go("lista/" + id)] }) } // se ha ido a otra pantalla: no se la mueve
      go("lista/" + id);
      start("list", id, { quiet: true });
    };
    try {
      const id = await make(show);
      if (!shown) show(id);
      return true;
    } catch (e){
      unprime();
      const message = e.name === "AbortError" ? "" : e.message;
      tell(message);
      if (shown && message) say(message); // ya está viendo la lista: que se entere allí
      return false;
    }
  }

  redraw = drawTop;
  drawTop();
  drawBelow();
  const offs = [builder.subscribe(drawTop), playback.subscribe(drawBelow)];
  const poll = setInterval(() => { if (morningNews().today?.data.state === "working") docs.sync().catch(() => {}) }, POLL);

  return {
    title: "",
    tab: "Inicio",
    node: h("div", {},
      h("div", { class: "brand" }, "Sintonía"),
      notices,
      h("div", { class: "hero" }, h("h1", {}, "¿Qué te apetece escuchar?"), h("div", { class: "ask" }, text, mic.button), kinds, scale, main, bad, cost, voices, paste, step),
      sections),
    update: changed => { if (["list", "play", "program", "request", "source", "schedule"].some(k => changed.has(k))) drawBelow() },
    leave(){ here = false; redraw = () => {}; clearInterval(poll); mic.stop?.(); offs.forEach(off => off()) },
  };
}
