// La pantalla de un programa: la espera, el fallo y el programa ya hecho.
// El programa lo escribe el servidor: aquí solo se lee o se borra.
import { docs, prefs, setPrefs } from "../session.js";
import { api } from "../api.js";
import { close, feel, jump, kindOf, next, playback, prev, seek, setRate, start, toggle, voteOf } from "../playback.js";
import { longTime } from "../core/text.js";
import { h, iconButton, swap } from "./dom.js";
import { dial, progress } from "./scale.js";
import { sheet } from "./parts.js";
import { rateTool, tool } from "./players.js";
import { sleep } from "../sleep.js";
import { sleepTool } from "./sleep-sheet.js";

const POLL = 4000, DAY = 864e5;
const LIFE_DAYS = 29, WARN_DAYS = 5; // el servidor lo borra a los 29 días de crearlo
const COST = "Cuesta unos 40 céntimos y tarda unos minutos";

const chapterAt = (program, at) => Math.max(0, program.chapters.findLastIndex(c => c.start <= at + .3));
const startsOf = program => program.chapters.map(c => c.start);

function verdictOf({ verdict, note, sources = [] }){
  if (verdict === "confirmed") return ["ok", `Contrastado con ${sources.length} ${sources.length === 1 ? "fuente" : "fuentes"}`];
  if (verdict === "wrong") return ["warn", "El vídeo se equivoca" + (note ? ". " + note : "")];
  return ["warn", "Sin confirmar: solo lo dice el vídeo"];
}
const videosOf = (program, chapter) => chapter.videos.map(id => program.videos.find(v => v.id === id)).filter(Boolean);

function linksOf(program, chapter){
  const videos = videosOf(program, chapter).map(v => [`https://www.youtube.com/watch?v=${v.id}`, "Vídeo: " + v.channel]);
  // Dos comprobaciones pueden citar la misma página: se enlaza una sola vez.
  const sources = new Map(chapter.checks.flatMap(c => c.sources || []).map(s => [s.url, s.title || new URL(s.url).hostname]));
  return [...videos, ...sources].map(([href, text]) => h("a", { href, target: "_blank", rel: "noopener" }, text));
}

function expiry(program){
  const days = Math.ceil((program.createdAt + LIFE_DAYS * DAY - Date.now()) / DAY);
  if (!(days < WARN_DAYS)) return "";
  return days <= 1 ? "Se borrará solo antes de un día." : `Se borrará solo en ${days} días.`;
}

export default function programScreen({ params: [id], go }){
  const head = h("div", { class: "top" }), content = h("div"), box = h("div", {}, head, content);
  const bar = progress(s => playFrom(s));
  // Las partes del programa hecho se crean una vez: si la barra saliera de la página, se soltaría el dedo que la arrastra.
  const info = h("div", { class: "now-info" }), controls = h("div", { class: "controls" }), tools = h("div", { class: "tools" }), detail = h("div");
  let mounted = "", stageLine = null;
  let synced = false, offline = false, left = false;
  let wanted = null; // segundo pedido mientras el audio todavía se está cargando
  let shownChapter = 0, scriptOpen = false;

  const read = () => docs.get("program", id);
  const mine = () => playback.now?.type === "program" && playback.now.id === id ? playback.now : null;
  const isLive = () => mine()?.length > 0;

  /* ---------- Sonido ---------- */
  function position(){
    if (isLive()) return mine().at;
    if (wanted !== null) return wanted;
    const saved = docs.get("play", id);
    return saved && !saved.done ? saved.t : 0;
  }
  // Sirve para saltar tanto si está sonando como si no. playback solo sabe empezar por donde se dejó: se apunta ahí el segundo pedido.
  function playFrom(seconds){
    const at = Math.min(Math.max(0, seconds), read().seconds);
    if (isLive()){ seek(at); if (!mine().playing) toggle(); return }
    wanted = at;
    docs.put("play", id, { type: "program", mode: "audio", key: id, t: Math.floor(at), done: false });
    start("program", id);
    draw();
  }
  function playOrPause(){
    if (isLive() || mine()?.playing) toggle(); else playFrom(position());
  }
  function skipChapter(step){
    if (isLive()) return step > 0 ? next() : prev();
    const chapters = read().chapters, to = chapters[chapterAt(read(), position()) + step];
    if (to) playFrom(to.start);
  }
  function skipSeconds(seconds){
    if (isLive()) jump(seconds); else playFrom(position() + seconds);
  }

  /* ---------- Acciones ---------- */
  function vote(videos, value){
    const already = videos.every(v => voteOf(v) === value);
    for (const v of videos) already ? docs.remove("taste", v.id) : feel(v, value);
  }
  function changeRate(rate){
    // Si suena otra cosa, setRate cambiaría su velocidad y no la de los programas.
    if (mine() || !playback.now) setRate(rate);
    else setPrefs({ rate: { ...prefs().rate, [kindOf(read())]: rate } });
    draw();
  }
  function showScript(open){
    scriptOpen = open; draw();
    if (open) detail.querySelector("button")?.focus();
  }
  function remove(){
    left = true;
    if (mine()) close();
    docs.remove("program", id);
    docs.remove("play", id);
    location.replace("#/biblioteca"); // «Volver» no debe llevar a un programa que ya no existe
  }
  function confirmRemove(){
    sheet("Eliminar el programa", [
      h("p", { class: "soft" }, "Se eliminará este programa. No se puede deshacer."),
      { text: "Eliminar", danger: true, onclick: remove },
    ]);
  }
  function openMenu(){
    sheet("Más opciones", [
      read().state === "ready" && { text: scriptOpen ? "Ocultar el guion" : "Leer el guion", onclick: () => showScript(!scriptOpen) },
      { text: "Eliminar el programa", danger: true, onclick: confirmRemove },
    ]);
  }
  async function retry(button, problem){
    const { request, minutes, format, show } = read();
    button.disabled = true; problem.hidden = true;
    try {
      await docs.sync();
      // El informativo se repite como informativo: si no, no saldría en la app Podcasts.
      const fresh = show ? await api("/api/morning", { method: "POST" }) : await api("/api/programs", { method: "POST", body: { request, minutes, format } });
      docs.remove("program", id);
      if (!left) location.replace("#/programa/" + fresh.id);
    } catch (e){
      button.disabled = false; problem.hidden = false; problem.textContent = e.message;
    }
  }

  /* ---------- Cabecera y estados sin programa hecho ---------- */
  function drawHead(program){
    swap(head,
      iconButton("left", "Volver", { "data-key": "back", onclick: () => history.length > 1 ? history.back() : go("biblioteca") }),
      h("h1", { class: "clamp1" }, program ? program.title || program.request : "Programa"),
      program && iconButton("more", "Más opciones", { "data-key": "menu", onclick: openMenu }));
  }
  function missingText(){
    if (synced) return "Este programa ya no está. Puedes pedir otro en Inicio.";
    return offline ? "No hay conexión. Se volverá a intentar en unos segundos." : "Cargando el programa";
  }
  function drawMissing(){
    swap(content, h("p", { class: "note", role: "status" }, missingText()));
  }
  function mountWaiting(program){
    stageLine = h("p", { role: "status" });
    const scale = dial(program.minutes, () => {});
    scale.classList.add("on");
    scale.querySelector("input").disabled = true; // solo enseña que está trabajando: no se toca
    scale.querySelector("output").textContent = longTime(program.minutes * 60);
    swap(content, h("div", { class: "lead" }, stageLine, scale, h("p", { class: "soft" }, "Puedes cerrar la web. Te esperará en la Biblioteca")));
  }
  function mountFailed(program){
    const problem = h("p", { class: "bad", role: "status", hidden: true });
    const button = h("button", { type: "button", class: "btn", onclick: () => retry(button, problem) }, "Reintentar");
    swap(content, h("div", { class: "lead" },
      h("p", { class: "bad", role: "status" }, program.error || "No se ha podido preparar el programa."),
      button, problem, h("p", { class: "soft" }, COST)));
  }

  /* ---------- El programa hecho ---------- */
  function drawInfo(program, here){
    const now = mine();
    const line = now?.note || (now?.waiting ? "Preparando el audio" : `Capítulo ${here + 1} de ${program.chapters.length}`);
    swap(info, h("p", { class: "where" }, line), h("h2", {}, program.chapters[here].title));
  }
  function drawBar(program){
    const length = isLive() ? mine().length : program.seconds;
    bar.set({ at: position(), length, starts: startsOf(program) });
  }
  function drawControls(){
    const playing = !!mine()?.playing;
    const button = (icon, label, onclick) => iconButton(icon, label, { "data-key": icon, onclick });
    swap(controls,
      button("prev", "Capítulo anterior", () => skipChapter(-1)),
      button("back15", "Retroceder 15 segundos", () => skipSeconds(-15)),
      iconButton(playing ? "pause" : "play", playing ? "Pausar" : "Reproducir", { class: "ico play" + (playing ? " on" : ""), "data-key": "play", onclick: playOrPause }),
      button("fwd15", "Avanzar 15 segundos", () => skipSeconds(15)),
      button("next", "Capítulo siguiente", () => skipChapter(1)));
  }
  function drawTools(program, here){
    const videos = videosOf(program, program.chapters[here]);
    const voteTool = (key, text, value) => tool(text, () => vote(videos, value),
      { class: "tool vote", "data-key": key, "aria-pressed": videos.length > 0 && videos.every(v => voteOf(v) === value) });
    swap(tools,
      rateTool(kindOf(program), changeRate),
      voteTool("like", "Me gusta", 2),
      voteTool("dislike", "No me gusta", -2),
      sleepTool()); // lo demás está en los tres puntos de arriba
  }
  function chapterRow(program, chapter, n, sounding){
    const title = `${n + 1}. ${chapter.title}`;
    return h("div", { class: "chapter" + (sounding ? " now" : "") },
      h("button", { type: "button", class: "open", "data-key": "chapter-" + n, "aria-current": sounding ? "true" : null, onclick: () => playFrom(chapter.start) },
        sounding ? h("b", {}, title) : title),
      chapter.checks.map(check => { const [tone, text] = verdictOf(check); return h("div", {}, h("p", { class: "claim" }, check.claim), h("p", { class: "verdict " + tone }, text)) }),
      h("div", { class: "sources" }, linksOf(program, chapter)));
  }
  function scriptText(program){
    return h("div", { class: "script" },
      h("button", { type: "button", class: "link", "data-key": "hide-script", onclick: () => showScript(false) }, "Ocultar el guion"),
      program.chapters.map((c, n) => [h("h2", {}, `${n + 1}. ${c.title}`), c.script.map(turn => h("p", {}, turn.text))]));
  }
  function drawDetail(program, here){
    const sounding = mine() ? here : -1;
    swap(detail,
      scriptOpen ? scriptText(program) : program.chapters.map((c, n) => chapterRow(program, c, n, n === sounding)),
      h("p", { class: "note" }, "Programa hecho con IA. Puede tener errores. ", expiry(program)));
  }
  function drawReady(program){
    const here = shownChapter = chapterAt(program, position());
    drawInfo(program, here); drawBar(program); drawControls(); drawTools(program, here); drawDetail(program, here);
  }

  /* ---------- Dibujo y datos ---------- */
  function draw(){
    if (left) return;
    const program = read(), view = program?.state || "missing";
    const changed = view !== mounted; mounted = view;
    drawHead(program);
    if (view === "missing") return drawMissing();
    if (view === "working"){
      if (changed) mountWaiting(program); // no se rehace en cada fase: la aguja volvería a empezar
      stageLine.textContent = program.stage;
      return;
    }
    if (view === "failed"){ if (changed) mountFailed(program); return }
    if (changed) swap(content, info, bar.node, controls, tools, h("div", { style: { height: "14px" } }), detail);
    drawReady(program);
  }
  async function refresh(){
    try { await docs.sync(); synced = true; offline = false }
    catch { offline = true }
    draw();
  }
  function onTime(time){
    const program = read();
    if (!mine() || program?.state !== "ready") return;
    wanted = null;
    bar.set({ ...time, starts: startsOf(program) });
    if (chapterAt(program, time.at) !== shownChapter) drawReady(program);
  }

  const stopPlayback = playback.subscribe(draw), stopTime = playback.onTime(onTime), stopSleep = sleep.subscribe(draw);
  const timer = setInterval(() => { const state = read()?.state; if (!state || state === "working") refresh() }, POLL);
  draw();
  refresh();

  return {
    title: read()?.title || "Programa",
    tab: "Biblioteca",
    node: box,
    update: kinds => { if (["program", "taste", "pref"].some(k => kinds.has(k))) draw() },
    leave(){ left = true; stopPlayback(); stopTime(); stopSleep(); clearInterval(timer) },
  };
}
