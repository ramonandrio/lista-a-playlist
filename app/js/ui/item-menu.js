// El menú de una fila (un vídeo o una canción) y el «no me gusta», que usan las listas y los reproductores.
import { docs, prefs } from "../session.js";
import { chosen, next, playback, pause, setOn, start, vote, voteOf } from "../playback.js";
import { openInYouTube } from "../video-player.js";
import { api } from "../api.js";
import { clock } from "../core/text.js";
import { say } from "./dom.js";
import { sheet } from "./parts.js";
import { openSleep, sleepText } from "./sleep-sheet.js";

const findRow = (listId, key) => docs.get("list", listId)?.items.find(i => i.key === key);
const sounding = (listId, key) => playback.now?.id === listId && playback.now.key === key;

// Vota -2, que aparta el vídeo. Si ya estaba votado así, repetir el voto lo quita y no hay nada que avisar.
export function dislike(listId, key){
  const row = findRow(listId, key); if (!row) return;
  vote(listId, key, -2);
  if (voteOf(chosen(row)) !== -2) return;
  const undo = () => { if (voteOf(chosen(row)) === -2) vote(listId, key, -2); setOn(listId, key, true) };
  say("No volverá a salir algo así", { action: ["Deshacer", undo] });
}

function remove(listId, key){
  const mine = sounding(listId, key);
  setOn(listId, key, false);
  if (mine){
    const { n, of } = playback.place();
    next();
    if (n === of) pause(); // era la última: sin esto seguiría sonando lo que se acaba de quitar
  }
  say("Quitado de la lista", { action: ["Deshacer", () => setOn(listId, key, true)] });
}

function chooseVersion(listId, key, sel){
  const list = docs.get("list", listId); if (!list) return;
  docs.put("list", listId, { ...list, items: list.items.map(i => i.key === key ? { ...i, sel } : i) });
  if (sounding(listId, key)) start("list", listId, { key }); // la key no cambia: es la misma fila con otro vídeo
}

function versions(listId, row){
  sheet("Elegir otra versión", row.options.map((o, n) => ({
    text: o.title,
    detail: [o.channel, clock(o.sec), n === row.sel && "elegida"].filter(Boolean).join(", "),
    onclick: () => chooseVersion(listId, row.key, n),
  })));
}

function voteOptions(listId, key, version){
  const mine = voteOf(version);
  return [
    { text: mine === 2 ? "Quitar el me gusta" : "Me gusta", onclick: () => vote(listId, key, 2) },
    { text: mine === -2 ? "Quitar el no me gusta" : "No me gusta", onclick: () => dislike(listId, key) },
  ];
}

// En los shorts se puede pasar del vídeo al resumen y al revés.
function modeOption(listId, key){
  const mode = playback.now?.id === listId ? playback.now.mode : prefs().mode;
  const other = mode === "audio" ? "video" : "audio";
  return { text: other === "audio" ? "Escuchar en español" : "Ver el vídeo", onclick: () => start("list", listId, { key, mode: other }) };
}

// Para seguir en YouTube desde una fila. Lo de aquí se para: si no, al volver sonarían los dos.
export function toYouTube(list, key){
  const from = list.items.filter(i => i.on || i.key === key);
  return { href: openInYouTube(from.slice(Math.max(0, from.findIndex(i => i.key === key))).map(i => chosen(i).id)), onclick: pause };
}
const youtubeLinks = (list, row) => [
  { text: "Abrir en YouTube", href: "https://www.youtube.com/watch?v=" + chosen(row).id, onclick: pause },
  { text: "Seguir la lista en YouTube", detail: "Con Premium, sigue sonando con el móvil bloqueado", ...toYouTube(list, row.key) },
];

export const isFollowed = version => !!docs.get("source", version.channelId);

// Con el identificador del canal basta: el servidor busca lo demás.
export async function follow({ channelId, channel }){
  try {
    const { id, name, handle, thumb, uploads } = await api("/api/channel?q=" + encodeURIComponent(channelId));
    docs.put("source", id, { name, handle, thumb, uploads, on: true });
    say(`Sigues a ${name}`, { action: ["Deshacer", () => docs.remove("source", id)] });
  } catch (e){ say(`No se ha podido seguir a ${channel}. ${e.message}`) }
}

export function unfollow({ channelId, channel }){
  const source = docs.get("source", channelId); if (!source) return;
  docs.remove("source", channelId);
  say(`Has dejado de seguir a ${channel}`, { action: ["Deshacer", () => docs.put("source", channelId, source)] });
}

export function itemMenu(listId, key){
  const list = docs.get("list", listId), row = findRow(listId, key); if (!row) return;
  const version = chosen(row);
  sheet("Opciones: " + version.title, [
    ...voteOptions(listId, key, version),
    row.options.length > 1 && { text: "Elegir otra versión", onclick: () => versions(listId, row) },
    list.type === "shorts" && modeOption(listId, key),
    version.channelId && !isFollowed(version) && { text: "Seguir este canal", detail: version.channel, onclick: () => follow(version) },
    sounding(listId, key) && { text: sleepText(), onclick: openSleep },
    row.on && { text: "Quitar de la lista", onclick: () => remove(listId, key) },
    ...youtubeLinks(list, row),
  ].filter(Boolean));
}
