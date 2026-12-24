import test from "node:test";
import assert from "node:assert/strict";
import { fakeD1, fakeKV } from "../fakes/d1.js";
import { getDoc, putDocs } from "../../worker/store.js";
import { checkClaim, cleanOutline, reviewScript, runProgram, voiceJobs } from "../../worker/program.js";

const mp3 = n => { const b = new Uint8Array(144 * n); for (let i = 0; i < n; i++) b.set([0xff, 0xf3, 0x64, 0xc4], i * 144); return b };
const videos = Array.from({ length: 4 }, (_, i) => ({ id: "video_0000" + i, title: "Vídeo " + i, channel: "Canal " + i, date: "2026-12-23", sec: 60 }));
const speech = n => Array.from({ length: n }, (_, i) => "palabra" + i).join(" ") + ".";
const outline = { title: "La IA de la semana", chapters: [{ title: "Uno", videos: [1, 2], minutes: 2, angle: "a" }, { title: "Dos", videos: [3], minutes: 1, angle: "b" }], checks: [{ chapter: 1, claim: "Cuesta 10 euros", query: "precio" }, { chapter: 9, claim: "x", query: "x" }], dropped: [{ video: 4, reason: "repetido" }] };
function world(over = {}){
  const env = { DB: fakeD1(), AUDIO: fakeKV(), OPENROUTER_API_KEY: "k" }, calls = [], steps = [];
  const answers = { note: () => ({ seen: true, what: "Algo pasa.", claims: [{ text: "Cuesta 10 euros", type: "fact" }], kind: "news", topic: "precio" }), outline: () => outline,
    check: () => ({ verdict: "confirmed", note: "Es así.", sources: [{ title: "Web", url: "https://web.es/a" }, { title: "Inventada", url: "https://nada.es" }] }), script: () => ({ chapters: [{ title: "Uno", turns: [{ who: "A", text: speech(300) }] }, { title: "Dos", turns: [{ who: "A", text: speech(150) }] }] }), ...over };
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body); if (url.endsWith("/audio/speech")){ calls.push(["voz", b]); return over.voice ? over.voice(b) : new Response(mp3(Math.ceil(b.input.length / 4))) }
    const name = b.response_format.json_schema.name; calls.push([name, b]); const a = answers[name](b, calls.filter(c => c[0] === name).length);
    return a instanceof Response ? a : Response.json({ usage: { cost: .01, prompt_tokens: 9000 }, choices: [{ finish_reason: "stop", message: { content: JSON.stringify(a), annotations: name === "check" ? [{ type: "url_citation", url_citation: { url: "https://web.es/a", title: "Web" } }] : [] } }] });
  };
  // Imita a Cloudflare: reintenta según la configuración, salvo que el error sea definitivo.
  class Fatal extends Error {}
  const step = { do: async (name, o, f) => { steps.push(name); for (let n = 0; ; n++) try { return JSON.parse(JSON.stringify(await f() ?? null)) } catch (e){ if (e instanceof Fatal || n >= o.retries.limit) throw e } } };
  const start = async (extra = {}) => { await putDocs(env, [{ kind: "program", id: "p1", at: 1, data: { request: "IA", minutes: 3, format: "solo", videos, state: "working", ...extra } }]); return runProgram({ step, env, id: "p1", Fatal }) };
  return { env, calls, steps, start, doc: async () => (await getDoc(env, "program", "p1"))?.data };
}
test("programa completo: capítulos, contraste, audio y coste", async () => {
  const w = world(); await w.start(); const d = await w.doc();
  assert.equal(d.state, "ready"); assert.equal(d.title, "La IA de la semana"); assert.equal(d.chapters.length, 2); assert.deepEqual(d.chapters[0].videos, ["video_00000", "video_00001"]); assert.equal(d.chapters[0].start, 0); assert.ok(d.chapters[1].start > 0 && Math.abs(d.chapters[1].start + d.chapters[1].seconds - d.seconds) < .001);
  assert.deepEqual(d.chapters[0].checks[0], { claim: "Cuesta 10 euros", verdict: "confirmed", note: "Es así.", sources: [{ title: "Web", url: "https://web.es/a" }] }); assert.deepEqual(d.dropped, [{ id: "video_00003", reason: "repetido" }]);
  assert.ok(d.cost > .07 && d.cost < .2, d.cost); assert.deepEqual((await w.env.AUDIO.list()).keys.map(k => k.name), ["programa/p1.mp3"]); assert.ok(w.calls.length < 45, "caben en el límite de 50 peticiones");
  const check = w.calls.find(c => c[0] === "check")[1]; assert.equal(check.plugins[0].engine, "exa"); assert.ok(check.messages[1].content.startsWith("precio"));
});
test("un guion con fallos se corrige una vez", async () => {
  const w = world({ script: (b, n) => n === 1 ? { chapters: [{ title: "Uno", turns: [{ who: "A", text: "Corto https://x.es" }] }] } : { chapters: [{ title: "Uno", turns: [{ who: "A", text: speech(300) }] }, { title: "Dos", turns: [{ who: "A", text: speech(150) }] }] } });
  await w.start(); assert.equal((await w.doc()).state, "ready"); const second = w.calls.filter(c => c[0] === "script")[1][1].messages[1].content; assert.match(second, /exactly 2 chapters/); assert.match(second, /Remove links/);
});
test("si algún vídeo falla se sigue; si no hay saldo se para y se explica", async () => {
  const some = world({ note: b => b.messages[1].content[1].video_url.url.endsWith("0") ? { seen: false, what: "", claims: [], kind: "news", topic: "" } : { seen: true, what: "Algo.", claims: [], kind: "news", topic: "t" }, outline: () => ({ ...outline, chapters: [{ title: "Uno", videos: [1], minutes: 1, angle: "" }], checks: [] }), script: () => ({ chapters: [{ title: "Uno", turns: [{ who: "A", text: speech(450) }] }] }) });
  await some.start(); assert.equal((await some.doc()).state, "ready"); assert.deepEqual((await some.doc()).chapters[0].videos, ["video_00001"]);
  const broke = world({ note: () => Response.json({ error: { message: "x" } }, { status: 402 }) }); await assert.rejects(broke.start()); const d = await broke.doc(); assert.equal(d.state, "failed"); assert.match(d.error, /saldo/); assert.equal(broke.calls.length, 4, "no reintenta si no hay saldo");
});
test("borrar el programa mientras se prepara lo detiene", async () => {
  const w = world(); const original = globalThis.fetch; globalThis.fetch = async (u, i) => { if (i.body.includes('"outline"')) await putDocs(w.env, [{ kind: "program", id: "p1", at: Date.now() + 1e6, gone: true }]); return original(u, i) };
  await assert.rejects(w.start(), /borrado/); assert.equal(await w.doc(), undefined); assert.ok(!w.calls.some(c => c[0] === "voz"));
});
test("piezas sueltas", async () => {
  const o = cleanOutline({ chapters: [{ title: "A", videos: [1, 1, 99], minutes: 3 }, { title: "B", videos: [1], minutes: 1 }, { title: "C", videos: [2], minutes: 1 }], checks: [], title: "T" }, 3, 8); assert.deepEqual(o.chapters.map(c => [c.title, c.videos, c.minutes]), [["A", [1], 6], ["C", [2], 2]]); assert.throws(() => cleanOutline({ chapters: [] }, 3, 8), /escaleta/);
  const script = { chapters: [{ turns: [{ who: "A", text: "Hola. " + speech(20) }, { who: "B", text: "¿Y eso?" }] }] }, jobs = voiceJobs("p", script, true); assert.deepEqual(jobs.map(j => [j.who, j.key]), [["diana", "parte/p/0-0"], ["alvaro", "parte/p/0-1"]]); assert.equal(voiceJobs("p", { chapters: [{ turns: [{ who: "A", text: Array(400).fill("Una frase corta.").join(" ") }] }] }, false).every(j => j.text.length <= 1800 && j.who === "marta"), true);
  assert.deepEqual(reviewScript({ chapters: [{ turns: [{ text: speech(150) }] }] }, { chapters: [1] }, { minutes: 1 }), []); assert.match(reviewScript({ chapters: [{ turns: [{ text: speech(150) + " 🎉" }] }] }, { chapters: [1] }, { minutes: 1 })[0], /emojis/);
  world({ check: () => ({ verdict: "confirmed", note: "", sources: [{ title: "Inventada", url: "https://nada.es" }] }) }); assert.equal((await checkClaim({ OPENROUTER_API_KEY: "k" }, { chapter: 1, claim: "c", query: "q" }, Date.now())).verdict, "unclear");
});
