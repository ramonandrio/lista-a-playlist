// Una lista (#/lista/<id>): un botón grande y las filas. Lo demás está en los menús o al final.
import { docs, prefs, setPrefs } from "../session.js";
import { builder, freshen, more, stop } from "../builder.js";
import { chosen, close, playback, setOn, setShuffle, start, toggle, voteOf } from "../playback.js";
import { api } from "../api.js";
import { longTime } from "../core/text.js";
import { h, icon, iconButton, say, swap } from "./dom.js";
import { listRow, segment, sheet, thumb } from "./parts.js";
import { itemMenu, toYouTube } from "./item-menu.js";
import { openSave } from "./save.js";
import { openShare } from "./share.js";
import { canRepeat, toggleHabitual, toggleText } from "./habitual.js";
import { price } from "../cost.js";

const count = (n, type) => `${n} ${type === "songs" ? (n === 1 ? "canción" : "canciones") : (n === 1 ? "vídeo" : "vídeos")}`;
const rowsOn = list => list.items.filter(i => i.on);

/* ---------- Menú de la lista ---------- */
function searchMore(id, fail){
  more(id)
    .then(n => say(n ? `He añadido ${count(n, docs.get("list", id)?.type)}` : "No hay más"))
    .catch(e => { if (e.name !== "AbortError") fail(e.message) });
}

// La hoja se abre al instante; las búsquedas que quedan se escriben cuando contesta el servidor.
function searchMoreOption(id, fail){
  const detail = h("span", {}, "Gasta una búsqueda");
  api("/api/usage").then(({ searches }) => {
    detail.textContent = searches.left === 1 ? "Gasta la última búsqueda de hoy" : `Gasta una búsqueda de las ${searches.left} que quedan hoy`;
    if (!searches.left) detail.textContent = "Hoy no quedan búsquedas";
  }).catch(() => {});
  return { text: "Buscar más", detail, onclick: () => searchMore(id, fail) };
}

function rename(id){
  const list = docs.get("list", id); if (!list) return;
  const input = h("input", { "aria-label": "Nombre de la lista", value: list.name, maxlength: 80 });
  const save = e => {
    e.preventDefault();
    const name = input.value.trim(), now = docs.get("list", id);
    document.getElementById("sheet").close();
    if (name && now) docs.put("list", id, { ...now, name });
  };
  sheet("Cambiar el nombre", [
    h("form", { class: "rename", onsubmit: save }, h("label", { class: "field" }, "Nombre de la lista", input), h("button", { class: "btn main", type: "submit" }, "Guardar")),
  ]);
  input.focus(); // dentro del mismo clic, para que el iPhone saque el teclado
}

function confirmRemove(id, go){
  const list = docs.get("list", id); if (!list) return;
  const remove = () => {
    if (playback.now?.id === id) close(); // antes de borrar: al cerrar se apunta por dónde ibas
    docs.remove("play", id);
    docs.remove("list", id);
    go("biblioteca");
  };
  sheet("Eliminar la lista", [
    h("p", { class: "ask-remove" }, `Se va a eliminar «${list.name}». No se puede deshacer.`),
    { text: "Eliminar la lista", danger: true, onclick: remove },
  ]);
}

function drive(id, go){
  if (playback.now?.id !== id) start("list", id);
  go("coche");
}

function listMenu(id, go, fail){
  const list = docs.get("list", id);
  // Mientras siguen llegando canciones, el creador vuelve a guardar la lista: cambiar el nombre o borrarla no duraría.
  if (builder.state?.id === id) return sheet("Opciones de la lista", [h("p", { class: "note" }, "Podrás cambiar el nombre o eliminarla cuando termine.")]);
  sheet("Opciones de la lista", [
    list.type === "songs" && { text: "Escuchar con el móvil bloqueado", detail: "Abre la lista en YouTube. Necesita Premium", ...toYouTube(list, playback.now?.id === id ? playback.now.key : docs.get("play", id)?.key) },
    list.more && searchMoreOption(id, fail),
    canRepeat(list) && { text: toggleText(list), detail: "Para repetir esta búsqueda con un toque", onclick: () => toggleHabitual(docs.get("list", id)) },
    { text: "Modo coche", onclick: () => drive(id, go) },
    { text: "Guardar en YouTube", onclick: () => openSave(id) },
    { text: "Compartir con un enlace", onclick: () => openShare(id) },
    { text: "Cambiar el nombre", onclick: () => rename(id) },
    { text: "Eliminar la lista", danger: true, onclick: () => confirmRemove(id, go) },
  ]);
}

/* ---------- Partes de la pantalla ---------- */
function header(list, id, go, fail){
  const back = () => history.length > 1 ? history.back() : go("biblioteca");
  return h("div", { class: "top" },
    iconButton("left", "Volver", { "data-key": "back", onclick: back }),
    h("h1", { class: "clamp1" }, list.name),
    iconButton("more", "Más opciones", { "data-key": "menu", onclick: () => listMenu(id, go, fail) }));
}

function summary(list){
  const rows = rowsOn(list);
  return h("p", { class: "soft" }, `${count(rows.length, list.type)}, ${longTime(rows.reduce((t, i) => t + chosen(i).sec, 0))}`);
}

function modeSelector(list, id){
  if (list.type !== "shorts") return null;
  const now = playback.now?.id === id ? playback.now : null;
  return segment("Modo", [["video", "Vídeo"], ["audio", "Resumen en español"]], now?.mode || prefs().mode, mode => {
    setPrefs({ mode });
    if (now) start("list", id, { key: now.key, mode });
  });
}

// Qué dice y qué hace el botón grande, según lo que esté pasando con esta lista.
function mainAction(list, id){
  const rows = rowsOn(list), saved = docs.get("play", id);
  const now = playback.now?.id === id && !saved?.done ? playback.now : null;
  if (now) return { text: now.playing ? "Pausar" : "Seguir", playing: now.playing, run: toggle };
  const at = saved && !saved.done ? rows.findIndex(i => i.key === saved.key) : -1;
  return { text: at > 0 ? `Seguir por el ${at + 1} de ${rows.length}` : "Escuchar", playing: false, run: () => start("list", id) };
}

function mainButton(list, id){
  const { text, playing, run } = mainAction(list, id);
  return h("button", { class: "btn sun", type: "button", "data-key": "go", disabled: !rowsOn(list).length, onclick: run },
    h("span", { class: playing ? "play on" : "play" }, icon(playing ? "pause" : "play")), text);
}

// Un toque mezcla la lista a la vista y la pone a sonar; otro la devuelve a su orden sin parar lo que suena.
function shuffleButton(list, id){
  if (rowsOn(list).length < 3) return null;
  const press = () => {
    const yes = !docs.get("list", id).order, sounding = playback.now?.id === id && !playback.now.ended;
    setShuffle(id, yes);
    if (yes && !sounding) start("list", id, { key: rowsOn(docs.get("list", id))[0].key });
  };
  // Mientras siguen llegando canciones, el creador vuelve a guardar la lista y el orden no duraría.
  return h("button", { class: "tool", type: "button", "data-key": "shuffle", "aria-pressed": !!list.order, disabled: builder.state?.id === id, onclick: press }, "Aleatorio");
}

function arriving(id){
  if (builder.state?.id !== id) return null;
  return h("div", { class: "note arriving" },
    h("span", { role: "status" }, builder.state.step),
    h("button", { class: "link", type: "button", "data-key": "stop", onclick: stop }, "Parar"));
}

function warnings(list, problem){
  return [
    problem && h("p", { class: "note bad", role: "status" }, problem),
    list.warn && h("p", { class: "note" }, list.warn),
    list.missing?.length > 0 && h("p", { class: "note" }, "No he encontrado: " + list.missing.join(", ")),
  ];
}

// Las filas de una lista. También salen debajo del resumen ampliado (now.js).
export function rows(list, id, open = key => start("list", id, { key })){
  const nowKey = playback.now?.id === id ? playback.now.key : null;
  return h("ul", { class: "rows" }, rowsOn(list).map(row => listRow(row, {
    now: row.key === nowKey,
    vote: voteOf(chosen(row)),
    follows: !!docs.get("source", chosen(row).channelId),
    onOpen: () => open(row.key),
    onMore: () => itemMenu(id, row.key),
  })));
}

function searched(list){
  const { want } = list;
  if (!want?.queries?.length) return null;
  const days = want.days === 1 ? ", último día" : want.days ? `, últimos ${want.days} días` : "";
  return [
    h("p", { class: "note" }, "Buscado: " + want.queries.map(q => `«${q}»`).join(", ") + days),
    canRepeat(list) && h("p", { class: "aside" }, h("button", { class: "link", type: "button", "data-key": "habitual", onclick: () => toggleHabitual(list) }, toggleText(list))),
  ];
}

function setAsideRow(row, id){
  const version = chosen(row);
  return h("li", { class: "off" },
    h("div", { class: "open" }, thumb(version), h("div", {}, h("div", { class: "name clamp2" }, version.title), h("div", { class: "meta" }, version.channel))),
    h("button", { class: "link", type: "button", "data-key": "back-" + row.key, "aria-label": "Recuperar: " + version.title, onclick: () => setOn(id, row.key, true) }, "Recuperar"));
}

// Los apartados no se crean hasta que se piden.
function setAside(list, id, open, flip){
  const off = list.items.filter(i => !i.on); if (!off.length) return null;
  const one = off.length === 1, word = list.type === "songs" ? (one ? "canción apartada" : "canciones apartadas") : (one ? "vídeo apartado" : "vídeos apartados");
  return [
    h("p", { class: "aside" }, h("button", { class: "link", type: "button", "data-key": "aside", "aria-expanded": open, onclick: flip }, `${off.length} ${word}`)),
    open && h("ul", { class: "rows" }, off.map(row => setAsideRow(row, id))),
  ];
}

const gone = go => h("div", { class: "empty" },
  h("h1", {}, "Esta lista ya no está"),
  h("button", { class: "btn", type: "button", onclick: () => go("biblioteca") }, "Ir a la Biblioteca"));

export default function listScreen({ params: [id], go }){
  const box = h("div");
  let asideOpen = false, problem = "";
  const fail = message => { problem = message; draw() };
  const flip = () => { asideOpen = !asideOpen; draw() };

  function draw(){
    const list = docs.get("list", id);
    if (!list) return swap(box, gone(go));
    if (builder.state?.id === id) problem = "";
    swap(box,
      header(list, id, go, fail),
      h("div", { class: "lead" }, summary(list), modeSelector(list, id), list.type === "shorts" && h("p", { class: "soft fine" }, `Cada resumen nuevo cuesta ${price("voice")}. El vídeo, nada.`), h("div", { class: "play-row" }, mainButton(list, id), shuffleButton(list, id))),
      arriving(id),
      warnings(list, problem),
      rows(list, id),
      searched(list),
      setAside(list, id, asideOpen, flip));
  }

  draw();
  freshen(id).catch(() => {});
  const offs = [playback.subscribe(draw), builder.subscribe(draw)];
  return { title: docs.get("list", id)?.name || "Lista", tab: "Biblioteca", node: box, update: draw, leave(){ offs.forEach(off => off()) } };
}
