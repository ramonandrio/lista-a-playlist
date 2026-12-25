// Lo que cuesta cada cosa en OpenRouter. Al principio es un cálculo; en cuanto se usa, la media de lo que ha costado de verdad.
import { docs } from "./session.js";
const GUESS = { list: .03, rerun: .005, voice: .03, program: .4 }; // dólares
// Apunta un gasto real. kind: "list" crear una lista · "rerun" repetir una habitual · "voice" un resumen hablado
export function spent(kind, dollars){
  if (!(dollars > 0)) return;
  const all = docs.get("cost", "media") || {}, [n = 0, total = 0] = all[kind] || [];
  docs.put("cost", "media", { ...all, [kind]: [n + 1, total + dollars] });
}
export function usual(kind, minutes){
  if (kind === "program"){ // los programas ya guardan lo que costaron: se calcula por minuto
    const done = docs.list("program").map(p => p.data).filter(p => p.state === "ready" && p.cost > 0 && p.minutes > 0);
    return done.length ? done.reduce((t, p) => t + p.cost, 0) / done.reduce((t, p) => t + p.minutes, 0) * minutes : GUESS.program;
  }
  const [n, total] = docs.get("cost", "media")?.[kind] || [];
  return n ? total / n : GUESS[kind];
}
// «unos 3 céntimos», «menos de 1 céntimo» o «unos 1,20 $»
export function price(kind, minutes){
  const dollars = usual(kind, minutes), cents = Math.round(dollars * 100);
  if (dollars >= 1) return `unos ${dollars.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
  return cents < 1 ? "menos de 1 céntimo" : cents === 1 ? "1 céntimo" : `unos ${cents} céntimos`;
}
