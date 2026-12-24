// Tus gustos: lo que la persona pide en texto, los idiomas y los vídeos que ha valorado. Se guarda solo, sin botón.
import { docs, prefs, setPrefs } from "../session.js";
import { h, iconButton, say, swap } from "./dom.js";
import { sheet } from "./parts.js";

const LANGS = [["es", "Español"], ["en", "Inglés"], ["pt", "Portugués"], ["it", "Italiano"], ["fr", "Francés"]];
const SAVE_DELAY_MS = 300; // así no se guarda en cada letra, pero casi enseguida

// Los votos de «me gusta» y «no me gusta». Lo que solo se ha visto o se deduce no sale aquí.
const votes = () => docs.list("taste").filter(d => Math.abs(d.data.v) === 2);

function forget({ id, data }){
  docs.remove("taste", id);
  say("Quitado", { action: ["Deshacer", () => docs.put("taste", id, data)] });
}

// «Te gusta» o «No te gusta» se dice con palabras: no depende solo del color.
function voteRow(doc){
  const { t, c, v } = doc.data;
  return h("li", {}, h("div", { class: "item" },
    h("span", { class: "grow" }, t, h("small", {}, [c, v > 0 ? "Te gusta" : "No te gusta"].filter(Boolean).join(". "))),
    h("button", { type: "button", class: "link", "data-key": "quit-" + doc.id, onclick: () => forget(doc) }, "Quitar")));
}

function forgetAll(){
  for (const d of docs.list("taste")) docs.remove("taste", d.id);
  say("Gustos borrados");
}
function askForgetAll(){
  sheet("¿Borrar todo lo aprendido?", [{ text: "Borrar todo", detail: "Se olvidan todos los gustos que has valorado. No se puede deshacer.", danger: true, onclick: forgetAll }]);
}

function toggleLang(id, on){
  const current = prefs().langs;
  setPrefs({ langs: LANGS.map(([code]) => code).filter(code => code === id ? on : current.includes(code)) }); // mismo orden siempre
}
const langRow = ([id, name]) => h("label", { class: "item" },
  h("input", { type: "checkbox", checked: prefs().langs.includes(id), onchange: e => toggleLang(id, e.target.checked) }),
  h("span", { class: "grow" }, name));

export default function tastes({ go }){
  // El campo se crea una vez: si se redibujara mientras se escribe, se perdería el cursor.
  let pending = null, timer = 0;
  const note = h("textarea", {
    "aria-label": "Tus preferencias", rows: 4, placeholder: "Noticias y explicaciones; nada de bebés con IA",
    oninput: e => { pending = e.target.value; clearTimeout(timer); timer = setTimeout(saveNote, SAVE_DELAY_MS) },
  });
  note.value = prefs().note;
  function saveNote(){
    clearTimeout(timer);
    if (pending === null) return;
    setPrefs({ note: pending });
    pending = null;
  }

  const voteList = h("div");
  const drawVotes = () => {
    const shown = votes();
    swap(voteList, shown.length
      ? h("ul", {}, shown.map(voteRow))
      : h("p", { class: "note" }, "Aquí salen los vídeos que has valorado con «Me gusta» o «No me gusta»."));
  };

  drawVotes();
  return {
    title: "Tus gustos", tab: "Ajustes",
    node: h("div", {},
      h("div", { class: "top" }, iconButton("left", "Volver a Ajustes", { onclick: () => go("ajustes") }), h("h1", {}, "Tus gustos")),
      h("div", { class: "section" }, h("label", { class: "field" }, "Tus preferencias", note)),
      h("div", { class: "section" }, h("h2", {}, "Idiomas"), LANGS.map(langRow)),
      h("div", { class: "set" }, h("h2", {}, "Lo que has valorado"), voteList),
      h("div", { class: "section" }, h("button", { type: "button", class: "btn", onclick: askForgetAll }, "Borrar todo lo aprendido"))),
    update: kinds => { if (kinds.has("taste")) drawVotes() },
    leave: saveNote, // lo que se escribe en el último momento no se pierde
  };
}
