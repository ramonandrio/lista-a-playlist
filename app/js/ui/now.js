// El resumen que suena, ampliado (#/sonando).
import { chosen, playback, retry, seek, start } from "../playback.js";
import { api } from "../api.js";
import { docs } from "../session.js";
import { ago } from "../core/text.js";
import { sleep } from "../sleep.js";
import { h, iconButton, say, swap } from "./dom.js";
import { progress } from "./scale.js";
import { follow, isFollowed, unfollow } from "./item-menu.js";
import { rows } from "./list.js";
import { controls, hasFailed, moreTool, position, rateTool, tool } from "./players.js";
import { sleepTool } from "./sleep-sheet.js";

/* ---------- Copiar los textos, para usarlos fuera ---------- */
const block = (version, script) => `${version.title}\n${version.channel} · https://www.youtube.com/watch?v=${version.id}\n\n${script}`;
// El iPhone solo deja copiar dentro del toque: se le da ya el texto «que llegará», y lo espera él.
async function copy(text){
  try { await navigator.clipboard.write([new ClipboardItem({ "text/plain": Promise.resolve(text).then(t => new Blob([t], { type: "text/plain" })) })]) }
  catch { await navigator.clipboard.writeText(await text) }
}
async function copyOne(n){
  try { await copy(block(playback.current(), n.info.script)); say("Texto copiado.") } catch { say("No se ha podido copiar. Mantén pulsado el texto y cópialo a mano.") }
}
// Solo los que ya están hechos: generar los demás costaría dinero.
async function copyAll(n){
  const list = docs.get("list", n.id), versions = list.items.filter(i => i.on).map(chosen); let count = 0;
  const text = api("/api/scripts", { method: "POST", body: { ids: versions.map(v => v.id) } }).then(({ scripts }) => {
    const done = versions.filter(v => scripts[v.id]); count = done.length;
    if (!count) throw new Error("ninguno");
    return [list.name, ...done.map(v => block(v, scripts[v.id]))].join("\n\n———\n\n");
  });
  try { await copy(text); say(count === versions.length ? `Copiados los ${count} resúmenes.` : `Copiados ${count} de ${versions.length}. Los demás aún no se han generado.`) }
  catch { say("No se ha podido copiar los resúmenes. Prueba otra vez.") }
}

function watchVideo(n){
  start("list", n.id, { key: n.key, mode: "video" });
  location.replace("#/lista/" + n.id); // sin resumen, esta pantalla se queda vacía: que «atrás» no vuelva a ella
}

// Quién hace el vídeo, y seguirlo sin salir de aquí. Las listas compartidas no traen el identificador del canal: entonces solo sale el nombre.
let following = ""; // canal que se está pidiendo al servidor: dos toques seguidos no lo piden dos veces
async function followAuthor(version, redraw){
  following = version.channelId; redraw();
  await follow(version);
  following = ""; redraw();
}
function author(version, redraw){
  const { channel, channelId, date } = version, mine = isFollowed(version);
  return h("div", { class: "author" },
    h("span", { class: "clamp1" }, [channel, ago(date)].filter(Boolean).join(", ")),
    channelId && h("button", {
      type: "button", class: "link", "data-key": "follow", disabled: following === channelId, "aria-label": `${mine ? "Dejar de seguir a" : "Seguir a"} ${channel}`,
      onclick: () => mine ? unfollow(version) : followAuthor(version, redraw),
    }, mine ? "Siguiendo" : "Seguir"));
}

export default function sounding({ go }){
  // Cada zona se redibuja por separado: la barra de avance no puede salir de la página mientras se arrastra.
  const header = h("div", { class: "top" }), info = h("div", { class: "now-info" }), track = h("div"), failure = h("div", { class: "lead" }),
    buttons = h("div", { class: "controls" }), tools = h("div", { class: "tools" }), script = h("div", { class: "script" }), queue = h("div", { class: "queue" });
  const empty = h("div", { class: "empty" }, h("h1", {}, "No suena ningún resumen"));
  const box = h("div", {}, empty, header, info, track, failure, buttons, tools, script, queue);
  let bar = null, barKey = "";

  const back = id => history.length > 1 ? history.back() : go("lista/" + id);

  function showTime({ at, length }){
    if (!bar) return;
    bar.node.querySelector("input").disabled = !length;
    bar.set({ at, length });
  }
  function drawProgress(n){
    // Una escala nueva por vídeo: la anterior se quedaría con el tiempo del que ya ha pasado.
    if (barKey !== n.key){ barKey = n.key; bar = progress(seek); track.replaceChildren(bar.node) }
    bar.node.classList.toggle("on", n.waiting); // la aguja recorre la escala mientras se prepara
    showTime(n);
  }
  function drawInfo(n, failed){
    const state = n.waiting ? "Preparando el resumen…" : `${position()}, resumen en español`;
    swap(info,
      h("p", { class: "where", role: "status" }, failed ? `${position()}, resumen en español` : n.note || state),
      h("h2", {}, playback.current().title),
      author(playback.current(), draw));
  }
  function drawFailure(n){
    swap(failure,
      h("p", { class: "bad", role: "alert" }, n.note),
      h("button", { type: "button", class: "btn", "data-key": "retry", onclick: retry }, "Reintentar"));
  }
  function drawScript(n){
    const text = n.info?.script;
    swap(script, text && [h("p", {}, text), h("p", { class: "soft" }, "Resumen hecho con IA. Puede tener errores."),
      h("div", { class: "copies" },
        h("button", { type: "button", class: "link", "data-key": "copy", onclick: () => copyOne(n) }, "Copiar el texto"),
        h("button", { type: "button", class: "link", "data-key": "copy-all", onclick: () => copyAll(n) }, "Copiar los de toda la lista"))]);
  }
  // La lista, para volver a uno anterior o saltar a otro. Al elegirlo se sube, para ver qué suena y leerlo.
  function drawQueue(n){
    const open = key => { start("list", n.id, { key, mode: "audio" }); scrollTo(0, 0) };
    swap(queue, h("h2", {}, "La lista"), rows(docs.get("list", n.id), n.id, open));
  }

  function draw(){
    const n = playback.now, here = n?.mode === "audio" && n.type === "list" && !!playback.current();
    empty.hidden = here;
    for (const part of [header, info, track, failure, buttons, tools, script, queue]) part.hidden = !here;
    if (!here) return;
    const top = queue.getBoundingClientRect().top;
    const failed = hasFailed(n);
    track.hidden = failed;
    failure.hidden = !failed;
    swap(header,
      iconButton("left", "Volver", { "data-key": "back", onclick: () => back(n.id) }),
      h("h1", { class: "clamp1" }, docs.get("list", n.id)?.name));
    drawInfo(n, failed);
    if (failed) drawFailure(n); else drawProgress(n);
    swap(buttons, controls(n));
    swap(tools, rateTool(n.kind), tool("Ver el vídeo", () => watchVideo(n)), moreTool(n), sleepTool());
    drawScript(n);
    drawQueue(n);
    // Al pasar al siguiente, el texto cambia de largo: si se está mirando la lista, que no se mueva bajo el dedo.
    if (top < innerHeight / 2) scrollBy(0, queue.getBoundingClientRect().top - top);
  }

  draw();
  const stopState = playback.subscribe(draw), stopTime = playback.onTime(showTime), stopSleep = sleep.subscribe(draw); // el botón «Apagar en…» muestra cuánto falta
  return {
    title: "Sonando",
    tab: "Biblioteca",
    node: box,
    update: kinds => { if (["list", "taste", "source"].some(k => kinds.has(k))) draw() },
    leave(){ stopState(); stopTime(); stopSleep() },
  };
}
