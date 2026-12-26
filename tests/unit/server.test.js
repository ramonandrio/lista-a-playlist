import test from "node:test";
import assert from "node:assert/strict";
import { fakeD1, fakeKV } from "../fakes/d1.js";
import app from "../../worker/index.js";
import { accessToken } from "../../worker/auth.js";
import { readReply } from "../../app/js/core/reply.js";

const CODE = "un-codigo-largo-de-prueba-123";
const mp3 = () => { const b = new Uint8Array(144 * 50); for (let i = 0; i < 50; i++) b.set([0xff, 0xf3, 0x64, 0xc4], i * 144); return b };
const chat = (data, extra = {}) => Response.json({ usage: { cost: 0.01, prompt_tokens: 9000 }, choices: [{ finish_reason: "stop", message: { content: JSON.stringify(data) } }], ...extra });
async function setup(routes){
  const env = { DB: fakeD1(), AUDIO: fakeKV(), ACCESS_CODE: CODE, YOUTUBE_API_KEY: "yt-secreta", OPENROUTER_API_KEY: "or-secreta", GOOGLE_CLIENT_ID: "cid" }, calls = [];
  globalThis.fetch = async (url, init = {}) => { calls.push({ url: String(url), body: init.body, auth: init.headers?.Authorization }); for (const [k, f] of Object.entries(routes)) if (String(url).includes(k)) return f(String(url), init); throw new Error("petición no prevista: " + url) };
  const cookie = "acceso=" + await accessToken(CODE);
  const go = (path, { method = "GET", body, headers = {}, anon } = {}) => app.fetch(new Request("https://x.dev" + path, { method, headers: { ...(anon ? {} : { Cookie: cookie }), ...headers }, body: body && JSON.stringify(body) }), env);
  return { env, calls, go };
}
test("sin acceso no se llega a nada", async () => {
  const { go, calls } = await setup({}); for (const p of ["/api/usage", "/api/sync", "/api/yt/search?q=x", "/api/config", "/api/voice/jNQXAC9IVRw.mp3"]) assert.equal((await go(p, { anon: true })).status, 401, p); assert.equal(calls.length, 0);
});
test("YouTube: cuenta las búsquedas, las guarda y no enseña la clave", async () => {
  const { go, calls } = await setup({ "/search": () => Response.json({ items: [1] }), "/videos": () => Response.json({ items: [] }), "/key": () => Response.json({ data: { usage_daily: 0.4, usage_monthly: 3.2, limit: 15, limit_remaining: 11.8 } }) });
  assert.deepEqual(await (await go("/api/yt/search?q=ia&part=snippet")).json(), { items: [1] }); await go("/api/yt/search?part=snippet&q=ia"); await go("/api/yt/videos?id=a");
  assert.equal(calls.filter(c => c.url.includes("/search")).length, 1, "la segunda sale de lo guardado");
  const u = await (await go("/api/usage")).json(); assert.deepEqual([u.searches.used, u.searches.left], [1, 99]); assert.ok(u.searches.resetAt > Date.now()); assert.deepEqual(u.spending, { today: 0.4, month: 3.2, limit: 15, remaining: 11.8 });
  assert.ok(calls[0].url.includes("key=yt-secreta")); assert.equal((await go("/api/yt/playlists?x=1")).status, 404);
});
test("YouTube: al agotarse el límite lo recuerda y no insiste", async () => {
  const { go, calls } = await setup({ "/search": () => Response.json({ error: { errors: [{ reason: "quotaExceeded" }] } }, { status: 403 }), "/key": () => Response.json({}, { status: 500 }) });
  const r = await go("/api/yt/search?q=a"); assert.equal(r.status, 429); assert.equal((await r.json()).error, "quota"); assert.equal((await go("/api/yt/search?q=b")).status, 429); assert.equal(calls.filter(c => c.url.includes("/search")).length, 1);
  const u = await (await go("/api/usage")).json(); assert.equal(u.searches.left, 0); assert.equal(u.spending, null);
});
test("resumen hablado: se hace una vez, se guarda y se sirve por trozos", async () => {
  const { go, calls, env } = await setup({ "/chat/completions": () => chat({ seen: true, script: "Un resumen." }), "/audio/speech": () => new Response(mp3()) }), video = { id: "jNQXAC9IVRw", title: "T", channel: "C", sec: 60 };
  const one = await (await go("/api/voice", { method: "POST", body: video })).json(); assert.equal(one.script, "Un resumen."); assert.equal(one.cached, false); assert.ok(one.seconds > 1.1 && one.seconds < 1.3);
  assert.equal((await (await go("/api/voice", { method: "POST", body: video })).json()).cached, true); assert.equal(calls.length, 2);
  const b = JSON.parse(calls[0].body); assert.equal(b.model, "google/gemini-3.8-flash"); assert.deepEqual(b.provider, { require_parameters: true, only: ["google-ai-studio"] }); assert.equal(b.messages[1].content[1].video_url.url, "https://www.youtube.com/watch?v=jNQXAC9IVRw");
  const part = await go("/api/voice/jNQXAC9IVRw.mp3", { headers: { Range: "bytes=0-1" } }); assert.equal(part.status, 206); assert.equal((await go("/api/voice/jNQXAC9IVRx.mp3")).status, 404); assert.equal((await go("/api/voice", { method: "POST", body: { id: "../x" } })).status, 400);
  assert.equal((await env.AUDIO.list({ prefix: "voz/" })).keys.length, 2);
});
test("resumen hablado: si el modelo no ha visto el vídeo, no se inventa nada", async () => {
  for (const reply of [() => chat({ seen: false, script: "" }), () => chat({ seen: true, script: "Inventado" }, { usage: { prompt_tokens: 300 } })]){
    const { go, calls } = await setup({ "/chat/completions": reply }); const r = await go("/api/voice", { method: "POST", body: { id: "jNQXAC9IVRw", title: "T", channel: "C", sec: 60 } }); assert.equal(r.status, 502); assert.equal((await r.json()).error, "unseen"); assert.equal(calls.length, 1);
  }
});
test("errores de los modelos con mensajes que se entienden", () => {
  const bad = (s, j) => { try { readReply(s, j); return null } catch (e){ return [e.code, e.fatal] } }, ok = c => ({ choices: [{ finish_reason: "stop", message: { content: c } }] });
  assert.deepEqual(bad(402, { error: {} }), ["credit", true]); assert.deepEqual(bad(200, { error: { code: 429 } }), ["busy", false]); assert.deepEqual(bad(200, { choices: [{ finish_reason: "length", message: { content: "{" } }] }), ["cut", false]); assert.deepEqual(bad(200, ok("hola")), ["format", false]); assert.deepEqual(bad(502, null), ["other", false]);
  assert.deepEqual(readReply(200, ok('```json\n{"a":1}\n```')).data, { a: 1 });
});
test("sincronizar por la red", async () => {
  const { go } = await setup({}); assert.deepEqual(await (await go("/api/sync", { method: "POST", body: { docs: [{ kind: "pref", id: "general", at: 5, data: { note: "ñ" } }] } })).json(), { saved: 1 });
  const r = await (await go("/api/sync?since=0")).json(); assert.equal(r.docs[0].data.note, "ñ"); assert.equal(r.seq, 1); assert.equal((await go("/api/sync", { method: "POST", body: { docs: "x" } })).status, 400);
});
test("entrar con un enlace: vale una vez, y solo lo puede crear quien ya está dentro", async () => {
  const { go } = await setup({}); assert.equal((await go("/api/pair", { method: "POST", anon: true })).status, 401);
  const { token } = await (await go("/api/pair", { method: "POST" })).json(); assert.match(token, /^[0-9a-f]{32}$/);
  const enter = pair => go("/api/login", { method: "POST", anon: true, body: { pair } }); assert.equal((await enter("0".repeat(32))).status, 401); assert.equal((await enter("../x")).status, 401);
  const ok = await enter(token); assert.equal(ok.status, 200); const cookie = ok.headers.get("Set-Cookie").split(";")[0]; assert.equal((await go("/api/config", { anon: true, headers: { Cookie: cookie } })).status, 200);
  assert.equal((await enter(token)).status, 401, "la segunda vez ya no vale");
});
test("textos de los resúmenes ya hechos: no genera ninguno y no acepta identificadores raros", async () => {
  const { go, calls, env } = await setup({}); await env.AUDIO.put("voz/jNQXAC9IVRw.json", JSON.stringify({ id: "jNQXAC9IVRw", script: "Uno." }));
  const r = await go("/api/scripts", { method: "POST", body: { ids: ["jNQXAC9IVRw", "aaaaaaaaaaa", "../x", 7] } }); assert.deepEqual(await r.json(), { scripts: { jNQXAC9IVRw: "Uno." } }); assert.equal(calls.length, 0);
  assert.equal((await go("/api/scripts", { method: "POST", anon: true, body: { ids: [] } })).status, 401);
});
