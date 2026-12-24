// Pasa todas las pruebas de navegador en cuatro partes a la vez, cada una con su servidor. Enseña solo los fallos y el recuento.
// npm run e2e               todas
// npm run e2e -- etapa1     solo las de un archivo
import { spawn } from "node:child_process";
const PARTS = 4, FIRST = Number(process.env.PUERTO || 8810), args = process.argv.slice(2);
const run = n => new Promise(ok => {
  const c = spawn("npx", ["playwright", "test", ...args, `--shard=${n + 1}/${PARTS}`, "--pass-with-no-tests"], { env: { ...process.env, PUERTO: String(FIRST + n * 20), FORCE_COLOR: "0" } }); let out = "";
  for (const s of [c.stdout, c.stderr]) s.on("data", d => { out += d });
  c.on("exit", code => ok({ code, out }));
});
const parts = await Promise.all(Array.from({ length: PARTS }, (_, n) => run(n))), count = w => parts.reduce((t, p) => t + Number(new RegExp(`(\\d+) ${w}`).exec(p.out)?.[1] || 0), 0);
for (const p of parts) if (p.code) console.log(p.out.split("\n").filter(l => l.trim() && !/WebServer|✓/.test(l)).join("\n"));
console.log(`\n${count("passed")} bien, ${count("failed")} mal`); process.exit(parts.some(p => p.code) ? 1 : 0);
