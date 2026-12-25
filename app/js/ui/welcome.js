// La primera vez (#/bienvenida): tres preguntas y la primera lista sonando. Sin menú, y se puede dejar para luego.
import { docs, prefs, setPrefs } from "../session.js";
import { api } from "../api.js";
import { prime } from "../playback.js";
import { price } from "../cost.js";
import { h, swap } from "./dom.js";
import { dial } from "./scale.js";
import { askFor } from "./home.js";

let interests = "", minutes = 0; // fuera de la pantalla: se conservan si va a traer sus suscripciones y vuelve

export default function welcome({ go }){
  minutes ||= prefs().minutes;
  const text = h("textarea", { id: "interests", rows: 3, placeholder: "Inteligencia artificial, crianza, jazz tranquilo…", enterkeyhint: "done", value: interests, oninput: () => { interests = text.value; problem.textContent = "" } });
  const channel = h("input", { id: "channel", type: "text", autocomplete: "off", autocapitalize: "off", placeholder: "@canal o un enlace suyo", onkeydown: e => { if (e.key === "Enter"){ e.preventDefault(); add() } } });
  const addButton = h("button", { type: "button", class: "btn", onclick: () => add() }, "Añadir"), channelNote = h("p", { class: "bad", role: "status" }), following = h("p", { class: "soft", role: "status" });
  const problem = h("p", { class: "bad", role: "status" });

  const drawFollowing = () => { const names = docs.list("source").map(s => s.data.name); following.textContent = names.length ? "Sigues a " + new Intl.ListFormat("es").format(names) + "." : "" };
  async function add(){
    const q = channel.value.trim(); if (!q) return;
    addButton.disabled = true; channelNote.textContent = "";
    try { const c = await api("/api/channel?" + new URLSearchParams({ q })); docs.put("source", c.id, { name: c.name, handle: c.handle, thumb: c.thumb, uploads: c.uploads, on: true }); channel.value = "" }
    catch (e){ channelNote.textContent = e.message }
    addButton.disabled = false;
  }
  const done = () => setPrefs({ minutes, welcomed: true });
  function begin(){
    const wish = text.value.trim();
    if (!wish){ problem.textContent = "Cuéntame qué te interesa, aunque sea una palabra."; text.focus(); return }
    prime(); // dentro del clic: así el iPhone deja que la lista empiece a sonar sola
    done(); setPrefs({ note: prefs().note || "Me interesa: " + wish });
    interests = ""; askFor(wish); go("");
  }
  const question = (n, title, hint, ...body) => h("div", { class: "section" }, h("h2", {}, `${n} de 3`), h("div", { class: "stack" }, h("label", { class: "ask-title", for: hint }, title), ...body));

  drawFollowing();
  return {
    title: "Bienvenida",
    node: h("div", { class: "welcome" },
      h("div", { class: "hero" }, h("h1", {}, "Tu emisora, en dos minutos"), h("p", { class: "soft" }, "Tres preguntas y te preparo la primera lista. Puedes dictarlas con el micrófono del teclado.")),
      question(1, "¿Qué te interesa?", "interests", h("div", { class: "ask" }, text)),
      question(2, "¿Cuánto rato sueles tener?", "mins", dial(minutes, value => { minutes = value })),
      question(3, "¿Sigues a alguien en YouTube?", "channel",
        h("p", { class: "soft" }, "Si quieres. Sus vídeos nuevos entran en tus listas sin gastar búsquedas."),
        h("div", { class: "field" }, channel), addButton, channelNote, following,
        h("button", { type: "button", class: "link", onclick: () => go("suscripciones") }, "Traer mis suscripciones de YouTube")),
      h("div", { class: "hero" },
        h("button", { type: "button", class: "btn main", onclick: begin }, "Preparar mi primera lista"), problem,
        h("p", { class: "soft" }, `Cuesta ${price("list")}. Todo esto se cambia después en Ajustes.`),
        h("button", { type: "button", class: "link", onclick: () => { done(); go("") } }, "Ahora no"))),
    update: kinds => { if (kinds.has("source")) drawFollowing() },
  };
}
