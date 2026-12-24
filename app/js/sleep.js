// El temporizador: apaga lo que suena a una hora, o al acabar el vídeo que suena ahora.
// Guarda la hora de fin y no una cuenta atrás, para que siga bien aunque el móvil esté bloqueado.
import { close, playback } from "./playback.js";

const CHECK_MS = 5_000; // por si el vídeo no avisa de su tiempo; el audio ya avisa con onTime
let until = null; // hora de fin, en milisegundos
let item = null; // clave del vídeo que sonaba al elegir «al acabar este»
const listeners = new Set();
const notify = () => { for (const f of listeners) f(sleep.left()) };

function check(){
  const overdue = until !== null && Date.now() >= until;
  const changed = item !== null && (playback.now?.key !== item || playback.now.ended); // ha pasado al siguiente, o era el último
  if (!overdue && !changed) return;
  until = null; item = null; // antes de cerrar: close() vuelve a llamar aquí
  close(); notify();
}

export const sleep = {
  // choice: {minutes} · {after: "item"} · null para quitarlo
  set(choice){
    until = choice?.minutes ? Date.now() + choice.minutes * 60_000 : null;
    item = choice?.after === "item" ? playback.now?.key ?? null : null;
    notify();
  },
  // minutos que faltan (redondeados hacia arriba), "item" si es al acabar, o null si no hay temporizador
  left(){
    if (item !== null) return "item";
    return until === null ? null : Math.max(0, Math.ceil((until - Date.now()) / 60_000));
  },
  subscribe(f){ listeners.add(f); return () => listeners.delete(f) },
};

playback.subscribe(check);
playback.onTime(check);
setInterval(check, CHECK_MS);
