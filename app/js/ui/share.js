// La hoja «Compartir» de una lista. El enlace lleva la lista entera: el servidor no guarda nada.
import { docs } from "../session.js";
import { chosen } from "../playback.js";
import { encodeList } from "../core/share.js";
import { h, say } from "./dom.js";
import { sheet } from "./parts.js";

// Solo van las filas que no están apartadas, con la versión que la persona ha elegido.
async function linkTo(list){
  const code = await encodeList({ name: list.name, kind: list.type, items: list.items.filter(i => i.on).map(chosen) });
  return location.origin + "/#/compartida/" + code;
}

async function copy(link){
  try { await navigator.clipboard.writeText(link); say("Enlace copiado.") }
  catch { say("No se ha podido copiar. Selecciona el enlace y cópialo a mano.") }
}

const row = (text, onclick) => h("button", { type: "button", class: "item", onclick }, h("span", { class: "grow" }, text));

export async function openShare(idLista){
  const list = docs.get("list", idLista); if (!list) return;
  const link = await linkTo(list);
  const field = h("div", { class: "field" }, "Enlace para compartir",
    h("input", { type: "text", readonly: true, value: link, "aria-label": "Enlace para compartir", onfocus: e => e.target.select() }));
  sheet("Compartir", [
    field,
    row("Copiar", () => copy(link)),
    navigator.share && row("Compartir", () => navigator.share({ title: list.name, url: link }).catch(() => {})),
  ]);
}
