// El resumen que suena, ampliado (#/sonando).
import { playback, retry, seek, start } from "../playback.js";
import { docs } from "../session.js";
import { ago } from "../core/text.js";
import { sleep } from "../sleep.js";
import { h, iconButton, swap } from "./dom.js";
import { progress } from "./scale.js";
import { follow, isFollowed, unfollow } from "./item-menu.js";
import { rows } from "./list.js";
import { controls, hasFailed, moreTool, position, rateTool, tool } from "./players.js";
import { sleepTool } from "./sleep-sheet.js";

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
    swap(script, text && [h("p", {}, text), h("p", { class: "soft" }, "Resumen hecho con IA. Puede tener errores.")]);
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
