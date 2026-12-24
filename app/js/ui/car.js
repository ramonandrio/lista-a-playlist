// El modo coche (#/coche): lo que suena, con botones grandes y sin menú, para tocarlo sin mirar la pantalla.
// El reproductor de vídeo reducido sigue abajo, como en el resto de pantallas: nada lo tapa.
import { docs } from "../session.js";
import { next, playback, prev, retry, start, toggle, vote, voteOf } from "../playback.js";
import { h, swap } from "./dom.js";
import { hasFailed, position } from "./players.js";

let lock = null, active = false;

// La pantalla no se apaga mientras se conduce. El sistema suelta el bloqueo al cambiar de app: se vuelve a pedir al regresar.
async function keepAwake(){
  if (lock || !active || document.hidden || !navigator.wakeLock) return;
  try {
    const got = await navigator.wakeLock.request("screen");
    if (!active) return got.release();
    lock = got;
    got.addEventListener("release", () => { if (lock === got) lock = null });
  } catch {} // sin permiso o sin batería: la pantalla se apaga como siempre
}
function letSleep(){ active = false; lock?.release().catch(() => {}); lock = null }

const titleOf = n => n.type === "list" ? playback.current()?.title : docs.get("program", n.id)?.title;
const big = (text, onclick, key) => h("button", { type: "button", class: "big", "data-key": key, onclick }, text);
const exitButton = back => h("button", { type: "button", class: "btn", "data-key": "exit", onclick: back }, "Salir");

function playingView(n, back){
  const list = n.type === "list", current = playback.current(), liked = !!current && voteOf(current) === 2;
  const line = [list && position(), n.waiting && "Preparando…", n.note].filter(Boolean).join(". ");
  return [
    h("div", { class: "now-info" }, h("h1", { class: "clamp2" }, titleOf(n)), h("p", { class: "where", role: "status" }, line)),
    h("div", { class: "row", role: "group", "aria-label": "Reproducción" },
      big("Anterior", prev, "prev"),
      big(n.playing ? "Pausar" : "Reproducir", hasFailed(n) ? retry : toggle, "play"),
      big("Siguiente", next, "next")),
    list && n.kind === "shorts" && n.mode === "video" && h("div", { class: "row" },
      h("button", { type: "button", class: "btn main", "data-key": "audio", onclick: () => start("list", n.id, { key: n.key, mode: "audio" }) }, "Pasar a resúmenes en español")),
    h("div", { class: "row" },
      list && h("button", { type: "button", class: "btn", "aria-pressed": liked, "data-key": "like", onclick: () => vote(n.id, n.key, 2) }, "Me gusta"),
      exitButton(back)),
  ];
}

function emptyView(back){
  return h("div", { class: "empty" }, h("h1", {}, "No suena nada"), h("p", { class: "soft" }, "Pon una lista a sonar y vuelve aquí."), exitButton(back));
}

export default function car({ go }){
  const box = h("div", { class: "car" });
  const back = () => history.length > 1 ? history.back() : go("");
  const draw = () => swap(box, playback.now ? playingView(playback.now, back) : emptyView(back));
  const again = () => { if (!document.hidden) keepAwake() };

  active = true; draw(); keepAwake();
  document.addEventListener("visibilitychange", again);
  const stop = playback.subscribe(draw);
  return {
    title: "Modo coche",
    node: box,
    update: kinds => { if (["list", "taste", "program"].some(k => kinds.has(k))) draw() },
    leave(){ stop(); document.removeEventListener("visibilitychange", again); letSleep() },
  };
}
