// La hoja «Apagar en…» y el botón que la abre. El temporizador en sí está en sleep.js.
import { playback } from "../playback.js";
import { sleep } from "../sleep.js";
import { h, say } from "./dom.js";
import { sheet } from "./parts.js";

const MINUTES = [15, 30, 45, 60];

const describe = left => left === "item" ? "Se apaga al acabar este." : left === null ? "Temporizador quitado." : `Se apaga en ${left} min.`;

function choose(choice){
  sleep.set(choice);
  say(describe(sleep.left()));
}

export function openSleep(){
  sheet("Apagar en…", [
    ...MINUTES.map(minutes => ({ text: `${minutes} minutos`, onclick: () => choose({ minutes }) })),
    playback.now && { text: "Al acabar este", onclick: () => choose({ after: "item" }) },
    sleep.left() !== null && { text: "Quitar el temporizador", onclick: () => choose(null) },
  ]);
}

// Lo mismo, como opción de un menú.
export const sleepText = () => sleep.left() === null ? "Apagar en…" : describe(sleep.left()).replace(/\.$/, "");

// Lo que se ve en la fila de herramientas: «Apagar en…», o cuánto falta si ya está puesto.
export function sleepTool(){
  const left = sleep.left();
  const text = left === null ? "Apagar en…" : left === "item" ? "Al acabar" : `${left} min`;
  const label = left === null ? {} : { "aria-label": `${describe(left)} Toca para cambiarlo.` };
  return h("button", { type: "button", class: "tool", "data-key": "sleep", onclick: openSleep, ...label }, text);
}
