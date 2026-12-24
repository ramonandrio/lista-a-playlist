// Traer los gustos de la web antigua: llegan en la dirección, detrás de #, así que no pasan por ningún servidor.
import { docs, prefs, setPrefs } from "../session.js";
import { h, say, swap } from "./dom.js";

const LANGS = ["es", "en", "pt", "it", "fr"];
const MAX_ITEMS = 400; // los que guardaba como mucho la web antigua
const MAX_TITLE = 120, MAX_CHANNEL = 120, MAX_NOTE = 1000;

/* ---------- Lo que viene en el enlace es texto de fuera: se valida campo a campo ---------- */
const cut = (value, max) => typeof value === "string" ? [...value.trim()].slice(0, max).join("") : ""; // por letras: no parte un emoji

const validId = id => typeof id === "string" && /^[\w-]{11}$/.test(id);
const validVote = v => Number.isInteger(v) && v >= -2 && v <= 2;

function readItems(list){
  if (!Array.isArray(list)) return [];
  const valid = list.slice(-MAX_ITEMS).filter(x => validId(x?.id) && validVote(x.v));
  const byId = new Map(valid.map(x => [x.id, { id: x.id, t: cut(x.t, MAX_TITLE), c: cut(x.c, MAX_CHANNEL), short: x.short === true, v: x.v }]));
  return [...byId.values()];
}

// Devuelve null si no se entiende.
function readLink(text){
  let raw;
  try { raw = JSON.parse(decodeURIComponent(text)) } catch { return null }
  if (!raw || typeof raw !== "object") return null;
  const langs = Array.isArray(raw.langs) ? LANGS.filter(code => raw.langs.includes(code)) : [];
  return { items: readItems(raw.items), note: cut(raw.note, MAX_NOTE), langs };
}

const isEmpty = ({ items, note, langs }) => !items.length && !note && !langs.length;

/* ---------- Juntar con lo que ya hay, sin borrar nada ---------- */
const missing = items => items.filter(x => !docs.get("taste", x.id));

// Los documentos se ordenan por la hora en que se guardan: con un milisegundo entre uno y otro, los últimos siguen siendo los más nuevos.
function nextMillisecond(){
  const now = Date.now();
  while (Date.now() === now);
}

function addItems(items){
  const fresh = missing(items); // del más antiguo al más nuevo, como venían
  for (const { id, ...data } of fresh){
    docs.put("taste", id, data);
    nextMillisecond();
  }
  return fresh.length;
}

const joinNotes = (mine, theirs) => !theirs || mine.includes(theirs) ? mine : [mine, theirs].filter(Boolean).join("\n");

function joinLangs(theirs){
  if (!theirs.length) return prefs().langs;
  // Si nunca se han guardado preferencias, los idiomas de partida no son una elección de la persona.
  const mine = docs.get("pref", "general") ? prefs().langs : [];
  return LANGS.filter(code => mine.includes(code) || theirs.includes(code));
}

function addPrefs({ note, langs }){
  if (note || langs.length) setPrefs({ note: joinNotes(prefs().note, note), langs: joinLangs(langs) });
}

/* ---------- Pantalla ---------- */
const ratings = n => n === 1 ? "1 valoración" : `${n.toLocaleString("es-ES")} valoraciones`;

function summary({ items, note, langs }){
  const count = missing(items).length;
  const parts = [count && ratings(count), (note || langs.length) && "tus preferencias"].filter(Boolean);
  return parts.length ? `Voy a añadir ${parts.join(" y ")}.` : "Ya tienes todas estas valoraciones.";
}

// Quita los datos de la dirección, para que no se queden en el historial. Sin ningún #: así ir después al inicio sí cambia de pantalla.
const forgetAddress = () => history.replaceState(null, "", location.pathname);

const screen = (...content) => h("div", {},
  h("div", { class: "top" }, h("h1", {}, "Traer tus gustos")),
  h("div", { class: "lead" }, ...content));

function broken(message, go){
  forgetAddress();
  return {
    title: "Traer tus gustos",
    node: screen(
      h("p", { class: "bad" }, message),
      h("p", {}, "Vuelve a la web antigua y pulsa otra vez «Abrir y llevar mis gustos»."),
      h("button", { type: "button", class: "btn", onclick: () => go("") }, "Ir al inicio")),
  };
}

export default function importTastes({ params: [text], go }){
  const data = readLink(text);
  if (!data) return broken("Este enlace está roto y no se puede leer.", go);
  if (isEmpty(data)) return broken("Este enlace no trae ningún gusto.", go);

  let left = false;
  const count = h("p", {}), problem = h("p", { class: "bad", role: "alert", hidden: true });
  const add = h("button", { type: "button", class: "btn main", "data-key": "add", onclick: accept }, "Añadir");
  const draw = () => swap(count, summary(data));

  async function accept(){
    add.disabled = true;
    problem.hidden = true;
    try {
      await docs.sync(); // antes de juntar hay que saber qué hay ya en los otros dispositivos
    } catch {
      problem.textContent = "No se ha podido conectar. Comprueba la conexión y pulsa «Añadir» otra vez.";
      problem.hidden = false;
      add.disabled = false;
      return;
    }
    if (left) return;
    const added = addItems(data.items);
    addPrefs(data);
    forgetAddress();
    go("gustos");
    say(added ? `Añadido: ${ratings(added)}` : "Gustos al día");
  }

  function decline(){
    forgetAddress();
    go("");
  }

  draw();
  return {
    title: "Traer tus gustos",
    node: screen(
      count,
      h("p", { class: "soft" }, "Se juntan con lo que ya tienes. No se borra nada."),
      add, problem,
      h("button", { type: "button", class: "link", onclick: decline }, "No añadir nada")),
    update: kinds => { if (kinds.has("taste")) draw() },
    leave: () => { left = true },
  };
}
