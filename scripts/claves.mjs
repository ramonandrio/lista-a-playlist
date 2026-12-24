// Guarda las claves en este ordenador para probar con los servicios de verdad. Lo ejecuta la persona, no el modelo: npm run claves
// Lo que se pega no se ve en pantalla. Va a .dev.vars, que no se sube nunca a GitHub.
import { createInterface } from "node:readline";
import { writeFileSync } from "node:fs";
import { Writable } from "node:stream";
let hidden = false;
const rl = createInterface({ input: process.stdin, output: new Writable({ write(c, e, done){ if (!hidden) process.stdout.write(c, e); done() } }), terminal: !!process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator](), ask = async text => { process.stdout.write(text); hidden = true; const { value } = await lines.next(); hidden = false; process.stdout.write("\n"); return String(value ?? "").trim() };
const youtube = await ask("Pega la clave de YouTube y pulsa Intro (no se verá): "), router = await ask("Pega la clave de OpenRouter y pulsa Intro (no se verá): "); rl.close();
if (!/^AIza[\w-]{30,}$/.test(youtube) || !/^sk-or-[\w-]{20,}$/.test(router)){ console.log("Alguna no tiene buena pinta: la de YouTube empieza por AIza y la de OpenRouter por sk-or-. No he guardado nada."); process.exit(1) }
writeFileSync(".dev.vars", `ACCESS_CODE=codigo-de-prueba-largo-1234\nYOUTUBE_API_KEY=${youtube}\nOPENROUTER_API_KEY=${router}\n`, { mode: 0o600 });
console.log("Guardadas en este ordenador. Ya puedes volver al chat.");
