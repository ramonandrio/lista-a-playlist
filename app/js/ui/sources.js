// Fuentes (etapa 2.1): los canales que sigue la persona y sus shorts nuevos. Nada de esto gasta búsquedas.
import { docs } from "../session.js";
import { api, yt } from "../api.js";
import { details } from "../core/youtube.js";
import { prime, start, unprime } from "../playback.js";
import { h, iconButton, say, swap } from "./dom.js";

const WATCHED_AT_ONCE = 20; // POST /api/fresh mira hasta 20 canales por vuelta
const NEWS_DAYS = 7;

const note = () => h("p", { class: "bad", role: "status", hidden: true });
const tell = (el, text) => { el.textContent = text; el.hidden = !text };

// Mira si el canal tiene algún short entre sus últimos 25 vídeos. Si no se puede comprobar, no avisa.
async function hasShorts(uploads){
  const { items = [] } = await yt("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: 25, fields: "items/contentDetails(videoId)" });
  return (await details(yt, items.map(i => i.contentDetails.videoId))).some(o => o.short);
}

// Una lista nueva con los shorts que llegan: cada vídeo es una fila, como en cualquier lista.
const newsList = options => ({
  name: "Novedades de tus canales", type: "shorts", request: "", minutes: 0, created: Date.now(),
  want: null, more: null, youtube: null,
  items: options.map(o => ({ key: o.id, q: o.title, options: [o], sel: 0, on: true })),
});

function sourceRow(s){
  const { name, handle } = s.data, paused = s.data.on === false;
  const toggle = h("input", { type: "checkbox", role: "switch", class: "switch", checked: !paused, "data-key": "on-" + s.id, "aria-label": `Novedades de ${name}`, onchange: e => docs.put("source", s.id, { ...s.data, on: e.target.checked }) });
  return h("li", {},
    h("div", { class: "open" }, h("div", { class: "name" }, name), h("div", { class: "meta" }, paused ? "En pausa" : handle)),
    h("label", {}, toggle),
    h("button", { type: "button", class: "link", "data-key": "quit-" + s.id, onclick: () => quit(s) }, "Quitar"));
}

// Se puede deshacer: el canal vuelve tal cual estaba.
function quit(s){
  docs.remove("source", s.id);
  say(`Has dejado de seguir a ${s.data.name}`, { action: ["Deshacer", () => docs.put("source", s.id, s.data)] });
}

export default function sources({ go }){
  const input = h("input", { type: "text", autocomplete: "off", placeholder: "@canal o un enlace suyo", onkeydown: e => { if (e.key === "Enter") add(addButton) } });
  const addNote = note(), newsNote = note(), watchedNote = h("p", { class: "soft", hidden: true });
  const listBox = h("div");
  const addButton = h("button", { type: "button", class: "btn", onclick: () => add(addButton) }, "Añadir");
  const newsButton = h("button", { type: "button", class: "btn main", onclick: () => seeNews(newsButton) }, "Ver novedades");

  function draw(){
    const rows = docs.list("source");
    const watching = rows.filter(s => s.data.on !== false).length;
    newsButton.disabled = rows.length === 0;
    tell(watchedNote, watching > WATCHED_AT_ONCE ? "Se miran 20 canales cada vez. Los demás se irán mirando solos." : "");
    swap(listBox,
      h("div", { class: "set" }, h("h2", {}, rows.length ? `Sigues ${rows.length} ${rows.length === 1 ? "canal" : "canales"}` : "Todavía no sigues ningún canal")),
      rows.length ? h("ul", { class: "rows" }, rows.map(sourceRow)) : null);
  }

  async function add(button){
    const text = input.value.trim();
    if (!text) return tell(addNote, "Escribe el @ de un canal o pega un enlace suyo.");
    button.disabled = true; tell(addNote, "");
    try {
      const channel = await api("/api/channel?" + new URLSearchParams({ q: text }));
      const before = docs.get("source", channel.id);
      docs.put("source", channel.id, { name: channel.name, handle: channel.handle, thumb: channel.thumb, uploads: channel.uploads, on: before?.on ?? true });
      input.value = "";
      if (!(await hasShorts(channel.uploads).catch(() => true))) tell(addNote, `${channel.name} no publica shorts. No aparecerá en las novedades.`);
    } catch (e) { tell(addNote, e.message) }
    finally { button.disabled = false }
  }

  // prime() va dentro del clic, antes de cualquier espera: así el primer sonido empieza en el mismo gesto.
  async function seeNews(button){
    button.disabled = true; tell(newsNote, "");
    prime();
    try {
      await docs.sync();
      await api("/api/fresh", { method: "POST" });
      const { options } = await api(`/api/fresh?days=${NEWS_DAYS}`);
      if (!options.length){ unprime(); return tell(newsNote, "Tus canales no han publicado shorts esta semana.") }
      const id = crypto.randomUUID();
      docs.put("list", id, newsList(options));
      go("lista/" + id); start("list", id, { quiet: true });
    } catch (e){ unprime(); tell(newsNote, e.message) }
    finally { button.disabled = false }
  }

  draw();
  return {
    title: "Fuentes",
    tab: "Ajustes",
    node: h("div", {},
      h("div", { class: "top" }, iconButton("left", "Volver", { onclick: () => history.length > 1 ? history.back() : go("ajustes") }), h("h1", {}, "Fuentes")),
      h("div", { class: "hero" }, h("label", { class: "field" }, "Añadir un canal", input), addButton, addNote),
      listBox,
      h("div", { class: "hero" }, newsButton, newsNote, watchedNote,
        h("button", { type: "button", class: "link", onclick: () => go("suscripciones") }, "Traer mis suscripciones de YouTube"))),
    update: kinds => { if (kinds.has("source")) draw() },
  };
}
