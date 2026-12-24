// La pantalla de quien recibe un enlace de lista. Se ve sin código de acceso: por eso no importa session.js ni playback.js al principio.
import { decodeList } from "../core/share.js";
import { clock, longTime } from "../core/text.js";
import { openInYouTube } from "../video-player.js";
import { h } from "./dom.js";
import { thumb } from "./parts.js";

const insideHere = () => { try { return localStorage.getItem("dentro") === "1" } catch { return false } };

const videoPage = o => `https://www.youtube.com/watch?v=${o.id}`;

// Cada fila enlaza a su vídeo. El enlace va sin subrayar: la fila ya dice que se puede tocar.
function videoRow(o){
  return h("li", {}, h("a", { class: "open", href: videoPage(o), target: "_blank", rel: "noopener", style: { textDecoration: "none" } },
    thumb(o),
    h("div", {}, h("div", { class: "name clamp2" }, o.title), h("div", { class: "meta" }, [o.channel, clock(o.sec)].join(", ")))));
}

// Solo carga session.js al pulsar: así la lista se puede ver sin código.
async function keepInLibrary(list, go){
  const { docs } = await import("../session.js");
  const id = crypto.randomUUID();
  // checked: 1 hace que, al abrirla, freshen() pida otra vez los datos de sus vídeos: el enlace no los lleva todos.
  docs.put("list", id, {
    name: list.name, type: list.kind, request: "", minutes: 0, created: Date.now(), checked: 1, want: null, more: null, youtube: null,
    items: list.items.map(o => ({ key: o.id, q: "", sel: 0, on: true, options: [o] })),
  });
  go("lista/" + id);
}

function listPage(list, go){
  const total = list.items.reduce((t, o) => t + o.sec, 0), kind = list.kind === "songs" ? "canciones" : "vídeos";
  const save = h("button", { type: "button", class: "btn", onclick: () => keepInLibrary(list, go) }, "Guardar en mi biblioteca");
  return h("div", {},
    h("div", { class: "lead" },
      h("h1", {}, list.name),
      h("p", { class: "soft" }, `${list.items.length} ${kind}, ${longTime(total)}`),
      h("a", { class: "btn main", href: openInYouTube(list.items.map(o => o.id)), target: "_blank", rel: "noopener" }, "Escuchar en YouTube"),
      insideHere() && save),
    h("ul", { class: "rows" }, list.items.map(videoRow)));
}

function brokenPage(){
  return h("div", { class: "empty" }, h("h1", {}, "Este enlace está incompleto"), h("p", { class: "soft" }, "Pide a quien te lo ha enviado que lo vuelva a compartir."));
}

export default async function shared({ params: [code], go }){
  const list = await decodeList(code);
  if (!list) return { title: "Enlace incompleto", node: brokenPage() };
  return { title: list.name, node: listPage(list, go) };
}
