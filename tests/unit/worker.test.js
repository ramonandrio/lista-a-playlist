import test from "node:test";
import assert from "node:assert/strict";
import { fakeD1 } from "../fakes/d1.js";
import { isAllowed, login, feedToken } from "../../worker/auth.js";
import { youtube } from "../../worker/youtube.js";
import { putDocs, docsSince, getDoc, bump, count, cached, sweep } from "../../worker/store.js";
import { audioResponse } from "../../worker/range.js";
import { madrid, isDue, quotaDay } from "../../worker/clock.js";
import { feedXml } from "../../worker/feed.js";

const env = () => ({ DB: fakeD1(), ACCESS_CODE: "un-codigo-largo-de-prueba-123" });
const post = (url, body) => new Request(url, { method: "POST", body: JSON.stringify(body) });

test("acceso: solo entra quien tiene el código, y la cookie no lo contiene", async () => {
  const e = env(), bad = await login(post("https://x.dev/api/login", { code: "otro" }), e), ok = await login(post("https://x.dev/api/login", { code: " un-codigo-largo-de-prueba-123 " }), e);
  assert.equal(bad.status, 401); assert.equal(ok.status, 200);
  const cookie = ok.headers.get("Set-Cookie");
  assert.match(cookie, /HttpOnly; SameSite=Strict; Max-Age=34560000; Secure$/); assert.ok(!cookie.includes("codigo"));
  const pair = cookie.split(";")[0];
  assert.equal(await isAllowed(new Request("https://x.dev", { headers: { Cookie: "a=1; " + pair } }), e), true);
  assert.equal(await isAllowed(new Request("https://x.dev"), e), false);
  assert.equal(await isAllowed(new Request("https://x.dev", { headers: { Cookie: pair } }), { ...e, ACCESS_CODE: "codigo-cambiado-000000000" }), false);
  assert.equal((await login(post("http://localhost/api/login", { code: "x" }), { ACCESS_CODE: "corto" })).status, 500);
  assert.ok(!(await login(post("http://localhost:8787/api/login", { code: "un-codigo-largo-de-prueba-123" }), e)).headers.get("Set-Cookie").includes("Secure"));
  assert.match(await feedToken(e.ACCESS_CODE), /^[0-9a-f]{40}$/);
});
test("documentos: gana el más reciente y cada dispositivo recibe solo lo nuevo", async () => {
  const e = env();
  assert.equal(await putDocs(e, [{ kind: "list", id: "a", at: 10, data: { name: "A" } }, { kind: "taste", id: "v", at: 10, data: { v: 2 } }, { kind: "otro", id: "z", at: 1, data: {} }]), 2);
  const first = await docsSince(e, 0); assert.equal(first.docs.length, 2); assert.equal(first.seq, 2);
  await putDocs(e, [{ kind: "list", id: "a", at: 5, data: { name: "vieja" } }]); assert.equal((await docsSince(e, first.seq)).docs.length, 0);
  await putDocs(e, [{ kind: "list", id: "a", at: 20, data: { name: "nueva" } }]);
  const next = await docsSince(e, first.seq); assert.deepEqual(next.docs.map(d => [d.id, d.data.name]), [["a", "nueva"]]); assert.equal(next.seq, 3);
  await putDocs(e, [{ kind: "list", id: "a", at: 30, gone: true }]); assert.equal(await getDoc(e, "list", "a"), null); assert.equal((await docsSince(e, 3)).docs[0].gone, true);
  await putDocs(e, Array.from({ length: 5 }, (_, i) => ({ kind: "request", id: "r" + i, at: 1, data: i }))); const page = await docsSince(e, 0, 3); assert.equal(page.docs.length, 3); assert.equal(page.more, true);
});
test("contadores y caché", async () => {
  const e = env(); await bump(e, "2026-12-24", "search"); assert.equal(await bump(e, "2026-12-24", "search", 2), 3); assert.equal(await count(e, "2026-12-25", "search"), 0);
  let made = 0; const make = async () => ({ n: ++made });
  assert.deepEqual(await cached(e, "k", 7, make), { value: { n: 1 }, hit: false }); assert.deepEqual(await cached(e, "k", 7, make), { value: { n: 1 }, hit: true });
  await cached(e, "viejo", -1, make); assert.equal((await cached(e, "viejo", 7, make)).hit, false); await sweep(e);
});
test("audio por trozos, como lo piden el iPhone y Podcasts", async () => {
  const b = new Uint8Array(1000).map((_, i) => i % 251), ask = (h = {}, method = "GET") => audioResponse(new Request("https://x.dev/a.mp3", { method, headers: h }), b, { etag: "z" });
  const all = ask(); assert.equal(all.status, 200); assert.equal(all.headers.get("Content-Length"), "1000"); assert.equal((await all.arrayBuffer()).byteLength, 1000);
  const two = ask({ Range: "bytes=0-1" }); assert.equal(two.status, 206); assert.equal(two.headers.get("Content-Range"), "bytes 0-1/1000"); assert.equal((await two.arrayBuffer()).byteLength, 2);
  const open = ask({ Range: "bytes=990-" }); assert.deepEqual([...new Uint8Array(await open.arrayBuffer())], [...b.subarray(990)]);
  assert.equal(ask({ Range: "bytes=-100" }).headers.get("Content-Range"), "bytes 900-999/1000"); assert.equal(ask({ Range: "bytes=5000-" }).status, 416);
  const head = ask({}, "HEAD"); assert.equal(head.headers.get("Content-Length"), "1000"); assert.equal(head.body, null); assert.equal(ask({ "If-None-Match": '"z"' }).status, 304);
});
test("hora de Madrid, también con el cambio de hora", () => {
  assert.deepEqual(madrid(Date.parse("2026-12-24T06:00:00Z")), { date: "2026-12-24", weekday: 4, minutes: 420 });
  assert.equal(madrid(Date.parse("2026-07-01T06:00:00Z")).minutes, 480); assert.equal(madrid(Date.parse("2026-12-24T23:30:00Z")).date, "2026-12-25");
  const plan = { on: true, days: [1, 2, 3, 4, 5], at: "07:30", last: "2026-12-23" }, t = s => Date.parse(s);
  assert.equal(isDue(plan, t("2026-12-24T05:40:00Z")), false); assert.equal(isDue(plan, t("2026-12-24T05:45:00Z")), true); assert.equal(isDue(plan, t("2026-12-24T08:29:00Z")), true); assert.equal(isDue(plan, t("2026-12-24T08:31:00Z")), false);
  assert.equal(isDue({ ...plan, last: "2026-12-24" }, t("2026-12-24T06:00:00Z")), false); assert.equal(isDue(plan, t("2026-12-26T06:00:00Z")), false); assert.equal(isDue({ ...plan, on: false }, t("2026-12-24T06:00:00Z")), false);
  assert.equal(quotaDay(Date.parse("2026-12-24T07:59:00Z")), "2026-12-23"); assert.equal(quotaDay(Date.parse("2026-12-24T08:00:00Z")), "2026-12-24");
});
test("canal RSS: textos con símbolos y datos que pide Apple", () => {
  const xml = feedXml({ title: "Sintonía", description: "Mi informativo", base: "https://x.dev", token: "abc", episodes: [{ id: "2026-12-24", title: `IA & leyes: "qué" <cambia>`, at: Date.parse("2026-12-24T06:30:00Z"), seconds: 724.4, bytes: 5800000, chapters: [{ title: "Uno & dos", start: 0, sources: [{ title: "A <b>", url: "https://e.com/?a=1&b=2" }] }, { title: "Dos", start: 75.2 }] }] });
  for (const s of ["<title>IA &amp; leyes: &quot;qué&quot; &lt;cambia&gt;</title>", "<pubDate>Thu, 24 Dec 2026 06:30:00 GMT</pubDate>", 'url="https://x.dev/podcast/abc/2026-12-24.mp3" length="5800000" type="audio/mpeg"', "<itunes:duration>724</itunes:duration>", "<itunes:block>Yes</itunes:block>", "00:01:15 Dos"]) assert.ok(xml.includes(s), s);
});
test("las búsquedas de shorts se guardan un día, para que mañana traigan otros; las de canciones, siete", async () => {
  const e = { DB: fakeD1(), YOUTUBE_API_KEY: "k" }, real = globalThis.fetch; let asked = 0; globalThis.fetch = async () => { asked++; return Response.json({ items: [] }) };
  try { for (const q of ["ia #shorts", "ia #shorts", "Battiato - Cuccurucucu"]) await youtube(e, "search", { q }) } finally { globalThis.fetch = real }
  const { results } = await e.DB.prepare("SELECT until FROM cache").all(); assert.equal(asked, 2); assert.deepEqual(results.map(r => Math.round((r.until - Date.now()) / 864e5)).sort(), [1, 7]);
});
