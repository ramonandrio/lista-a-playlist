// La hoja «Guardar en YouTube» de una lista.
import { docs, prefs } from "../session.js";
import { connect, isSaving, playlistUrl, ready, savePlaylist, videosToSave } from "../google.js";
import { h } from "./dom.js";
import { segment, sheet } from "./parts.js";

const PRIVACY = [["private", "Privada"], ["unlisted", "Oculta"], ["public", "Pública"]];
const count = n => n === 1 ? "1 vídeo" : `${n} vídeos`;
const link = (href, text) => h("a", { class: "btn", href, target: "_blank", rel: "noopener" }, text);

export function openSave(id){
  const list = docs.get("list", id);
  if (!list) return;
  let privacy = prefs().privacy, loaded = false, busy = false, error = null, result = null;

  // Los nodos se crean una vez y solo cambian: así no se pierde lo escrito ni deja de leerse el estado.
  const name = h("input", { value: list.name, maxlength: 150, autocomplete: "off", "data-key": "save-name" });
  const fields = h("div", { class: "stack" }, h("label", { class: "field" }, "Nombre", name), segment("Privacidad", PRIVACY, privacy, v => { privacy = v }));
  const about = h("p", { class: "soft" });
  const button = h("button", { type: "button", "data-key": "save-go", onclick: () => press() });
  const status = h("p", { role: "status" });
  const extra = h("div", { class: "stack" });

  /* ---------- Lo que se ve ---------- */
  function pending(){
    const now = docs.get("list", id), videos = videosToSave(now);
    return { youtube: now.youtube, total: videos.length, left: videos.filter(v => !now.youtube?.added.includes(v.id)).length };
  }
  function aboutText({ youtube, total, left }){
    if (busy || result) return "";
    if (!total) return "No hay vídeos que guardar.";
    if (!youtube) return "";
    if (!left) return "Ya está en YouTube.";
    return `${total - left} de ${total} ya están en YouTube. Se sigue por ahí, sin duplicar.`;
  }
  function extraNodes({ youtube, left }){
    if (busy) return [];
    if (result) return [...result.skipped.map(s => h("p", { class: "soft" }, `${s.title}. ${s.message}`)), link(result.url, "Abrir en YouTube")];
    return [
      error?.noChannel && link("https://www.youtube.com/create_channel", "Crear un canal"),
      error?.otherAccount && h("button", { type: "button", class: "link", onclick: () => press({ choose: true }) }, "Elegir otra cuenta"),
      youtube && !left && link(playlistUrl(youtube.id), "Abrir en YouTube"),
    ];
  }
  function draw(){
    const state = pending(), done = !!result && !result.skipped.length, again = !!state.youtube && !state.left;
    fields.hidden = busy || !!result || !!state.youtube;
    about.textContent = aboutText(state);
    about.hidden = !about.textContent;
    button.hidden = done;
    button.disabled = busy || !state.total || !loaded && !error;
    button.className = again && !busy ? "link" : "btn main";
    button.textContent = busy ? "Guardando" : !loaded && error ? "Reintentar" : again ? "Volver a guardar" : "Conectar y guardar";
    if (!busy){
      status.className = error ? "bad" : "";
      status.textContent = error ? error.message : result ? `Guardado en YouTube: ${count(result.added)}.` : "";
    }
    extra.replaceChildren(...extraNodes(state).filter(Boolean));
    extra.hidden = !extra.childElementCount;
  }

  /* ---------- Guardar ---------- */
  const failed = e => { busy = false; error = e; draw(); status.scrollIntoView({ block: "nearest" }) }; // con un vídeo delante la hoja es baja
  function follow(){
    const options = { name: name.value, privacy };
    savePlaylist(id, options, (added, total) => { status.textContent = `${added} de ${total}` })
      .then(r => { busy = false; result = r; draw() }, failed);
  }
  function working(text){
    busy = true; error = result = null;
    status.className = ""; status.textContent = text;
    draw();
  }
  function prepare(){
    error = null; draw();
    ready().then(() => { loaded = true; draw() }, failed);
  }
  function press(options){
    if (!loaded) return prepare();
    const connected = connect(options); // antes que nada: la ventana de Google solo se abre dentro del clic
    working("Conectando con Google");
    connected.then(follow, failed);
  }

  sheet("Guardar en YouTube", [h("div", { class: "stack" }, fields, about, button, status, extra)]);
  if (isSaving(id)){ loaded = true; working(""); follow() } else prepare();
}
