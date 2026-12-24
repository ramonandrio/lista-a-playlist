// Prepara un programa en el servidor de este ordenador y enseña todo lo que hace falta para juzgarlo.
// Con «npm run dev» en marcha GASTA dinero de verdad:  npm run programa -- "Novedades de IA de esta semana" 8 solo
// Con «npm run dev:fake», no gasta:                     PUERTO=8790 npm run programa -- "Novedades de IA" 5 duo
import { mkdirSync, writeFileSync } from "node:fs";
const [request, minutes = "8", format = "solo"] = process.argv.slice(2), base = "http://localhost:" + (process.env.PUERTO || 8787);
if (!request){ console.log('Falta la petición: npm run programa -- "Novedades de IA de esta semana" 8 solo'); process.exit(1) }
const login = await fetch(base + "/api/login", { method: "POST", body: JSON.stringify({ code: "codigo-de-prueba-largo-1234" }) }).catch(() => null);
if (!login?.ok){ console.log(login ? "El código de prueba no vale: ejecuta «npm run claves»." : `No hay servidor en ${base}: arranca «npm run dev».`); process.exit(1) }
const headers = { Cookie: login.headers.get("set-cookie").split(";")[0] }, get = async p => (await fetch(base + p, { headers })).json();
let since = 0; for (let more = true; more;){ const r = await get("/api/sync?since=" + since); since = r.seq; more = r.more }
const t = Date.now(), { id, message } = await (await fetch(base + "/api/programs", { method: "POST", headers, body: JSON.stringify({ request, minutes: Number(minutes), format }) })).json(); if (!id){ console.log(message); process.exit(1) }
let d, stage = "";
do { await new Promise(r => setTimeout(r, 2000)); const { docs } = await get("/api/sync?since=" + since); d = docs.find(x => x.kind === "program" && x.id === id)?.data || d; if (d?.stage && d.stage !== stage) console.log(`${Math.round((Date.now() - t) / 1000)} s  ${stage = d.stage}`) } while (d?.state !== "ready" && d?.state !== "failed");
if (d.state === "failed"){ console.log("Ha fallado: " + d.error); process.exit(1) }
const min = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`; mkdirSync(".wrangler/programas", { recursive: true });
const file = `.wrangler/programas/${id}.mp3`; writeFileSync(file, new Uint8Array(await (await fetch(`${base}/api/programs/${id}.mp3`, { headers })).arrayBuffer()));
console.log(`\n# ${d.title}\nPedido: ${minutes} min. Dura ${min(d.seconds)}. Coste: ${d.cost.toFixed(3)} $. Preparado en ${Math.round((Date.now() - t) / 1000)} s.\nAudio: ${file}\n\nVídeos:\n${d.videos.map(v => `- ${v.title} | ${v.channel}${d.dropped.some(x => x.id === v.id) ? "  (descartado: " + d.dropped.find(x => x.id === v.id).reason + ")" : ""}`).join("\n")}`);
for (const [n, c] of d.chapters.entries()) console.log(`\n## ${n + 1}. ${c.title}  [${min(c.start)}, ${Math.round(c.seconds)} s]\n${c.checks.map(k => `* ${k.verdict}: ${k.claim} → ${k.note} ${k.sources.map(s => s.url).join(" ")}`).join("\n")}\n${c.script.map(x => (format === "duo" ? x.who + ": " : "") + x.text).join("\n")}`);
