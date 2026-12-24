// Traer las suscripciones de YouTube y elegir cuáles seguir (#/suscripciones).
import { docs } from "../session.js";
import { yt } from "../api.js";
import { connect, ready, subscriptions } from "../google.js";
import { h, iconButton, say } from "./dom.js";

const channels = n => n === 1 ? "1 canal" : `${n} canales`;
const simple = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es"); // «Física» se encuentra con «fisica»

// Los datos que faltan de cada canal, de 50 en 50, que es lo que admite YouTube.
async function sourcesOf(ids){
  const found = [];
  for (let i = 0; i < ids.length; i += 50){
    const { items = [] } = await yt("channels", { part: "snippet,contentDetails", id: ids.slice(i, i + 50).join(",") });
    found.push(...items.map(c => [c.id, { name: c.snippet.title, handle: c.snippet.customUrl || "", thumb: c.snippet.thumbnails?.default?.url || "", uploads: c.contentDetails.relatedPlaylists.uploads, on: true }]));
  }
  return found;
}

export default function subscriptionsScreen({ go }){
  const picked = new Set();
  let loaded = false, busy = false, left = false;

  const back = () => history.length > 1 ? history.back() : go("fuentes");
  const header = h("div", { class: "top" }, iconButton("left", "Volver", { onclick: back }), h("h1", {}, "Suscripciones"));

  const intro = h("p", { class: "soft" }, "Trae los canales que sigues en YouTube y elige cuáles usar aquí.");
  const status = h("p", { role: "status" });
  const fetchButton = h("button", { type: "button", class: "btn main", disabled: true, onclick: () => press() }, "Traer mis suscripciones");
  const another = h("button", { type: "button", class: "link", hidden: true, onclick: () => press({ choose: true }) }, "Elegir otra cuenta");
  const start = h("div", { class: "lead" }, intro, fetchButton, status, another);

  const filter = h("input", { type: "search", autocomplete: "off", oninput: () => applyFilter() });
  const nothing = h("p", { class: "soft", role: "status" });
  const list = h("ul");
  const followButton = h("button", { type: "button", class: "btn main", onclick: () => follow() });
  const followStatus = h("p", { class: "bad", role: "status" });
  const picker = h("div", { hidden: true },
    h("div", { class: "lead" }, h("p", { class: "soft" }, "Elige entre 10 y 40. Con muchos más, los programas se llenan de ruido."), h("label", { class: "field" }, "Filtrar", filter), nothing),
    h("div", { class: "set picks" }, list),
    h("div", { class: "pick-bar" }, followStatus, followButton));

  const box = h("div", {}, header, start, picker);

  /* ---------- Elegir ---------- */
  function drawCount(){
    followButton.disabled = busy || !picked.size;
    followButton.textContent = busy ? "Siguiendo" : picked.size ? "Seguir " + channels(picked.size) : "Seguir canales";
  }
  function applyFilter(){
    const wanted = simple(filter.value.trim());
    let visible = 0;
    for (const li of list.children){
      li.hidden = !simple(li.textContent).includes(wanted);
      if (!li.hidden) visible++;
    }
    nothing.textContent = visible ? "" : "Ningún canal coincide.";
  }
  function row({ id, name }){
    const check = h("input", { type: "checkbox", onchange: () => { check.checked ? picked.add(id) : picked.delete(id); drawCount() } });
    return h("li", {}, h("label", { class: "item" }, h("span", { class: "grow" }, name), check));
  }
  function show(all){
    const followed = new Set(docs.list("source").map(s => s.id)), fresh = all.filter(c => !followed.has(c.id));
    list.replaceChildren(...fresh.map(row));
    filter.value = ""; applyFilter(); drawCount();
    picker.hidden = !fresh.length;
    intro.hidden = fetchButton.hidden = true;
    another.hidden = false;
    status.textContent = fresh.length ? "" : all.length ? "Ya sigues todos los canales de esta cuenta." : "Esta cuenta no tiene suscripciones.";
  }

  /* ---------- Traer ---------- */
  function working(text){
    status.className = ""; status.textContent = text;
    fetchButton.disabled = another.disabled = true;
    picker.hidden = true;
    picked.clear();
  }
  function failed(e){
    status.className = "bad"; status.textContent = e.message;
    fetchButton.hidden = false;
    fetchButton.disabled = another.disabled = false;
    fetchButton.textContent = loaded ? "Traer mis suscripciones" : "Reintentar";
    another.hidden = !e.otherAccount;
  }
  async function load(){
    const all = await subscriptions(n => { status.textContent = `Leyendo tus suscripciones: ${n}` });
    another.disabled = false;
    show(all);
  }
  function prepare(){
    status.textContent = "";
    fetchButton.textContent = "Traer mis suscripciones";
    fetchButton.disabled = true;
    ready().then(() => { loaded = true; fetchButton.disabled = false }, failed);
  }
  function press(options){
    if (!loaded) return prepare();
    const connected = connect(options); // antes que nada: la ventana de Google solo se abre dentro del clic
    working("Conectando con Google");
    connected.then(load).catch(failed);
  }

  /* ---------- Seguir ---------- */
  async function follow(){
    busy = true; followStatus.textContent = ""; drawCount();
    try {
      const sources = await sourcesOf([...picked]);
      for (const [id, data] of sources) docs.put("source", id, data);
      if (left) return;
      say(sources.length === 1 ? "Sigues 1 canal más." : `Sigues ${sources.length} canales más.`);
      go("fuentes");
    } catch (e){
      followStatus.textContent = e.message;
    } finally {
      busy = false; drawCount();
    }
  }

  prepare();
  return { title: "Suscripciones", tab: "Ajustes", node: box, leave(){ left = true } };
}
