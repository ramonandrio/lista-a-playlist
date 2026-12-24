import test from "node:test";
import assert from "node:assert/strict";
import { fakeD1, fakeKV } from "../fakes/d1.js";
import app from "../../worker/index.js";
import { accessToken, feedToken } from "../../worker/auth.js";
import { getDoc, putDocs } from "../../worker/store.js";
import { findChannel, freshVideos, refreshSources } from "../../worker/sources.js";
import { startMorning, tick } from "../../worker/podcast.js";
import { chooseVideos } from "../../worker/program.js";
import { buildList } from "../../app/js/core/planner.js";

const CODE = "un-codigo-largo-de-prueba-123", NOW = Date.parse("2026-12-24T05:50:00Z"), UC = c => "UC" + c.repeat(22);
const video = (id, channel, days = 1, w = 405) => ({ id, snippet: { title: "T " + id, channelTitle: channel, channelId: UC(channel), publishedAt: new Date(NOW - days * 864e5).toISOString(), thumbnails: {} }, contentDetails: { duration: "PT55S" }, player: { embedWidth: String(w), embedHeight: "720" } });
async function world(answers = {}){
  const env = { DB: fakeD1(), AUDIO: fakeKV(), ACCESS_CODE: CODE, YOUTUBE_API_KEY: "y", OPENROUTER_API_KEY: "o", started: [] }, calls = []; env.PROGRAMS = { create: async o => { if (env.started.some(x => x.id === o.id)) throw new Error("repetido"); env.started.push(o) } };
  globalThis.fetch = async (url, init) => {
    const u = new URL(url), name = u.pathname.split("/").pop(); calls.push([name, u, init?.body && JSON.parse(init.body)]);
    if (name === "channels") return Response.json({ items: u.searchParams.get("forHandle") === "@nadie" ? [] : [{ id: UC("a"), snippet: { title: "Canal A", customUrl: "@canala", thumbnails: {} }, contentDetails: { relatedPlaylists: { uploads: "UU" + "a".repeat(22) } } }] });
    if (name === "playlistItems") return u.searchParams.get("playlistId").includes("r") ? Response.json({ error: {} }, { status: 404 }) : Response.json({ items: ["1", "2", "3"].map((n, i) => ({ contentDetails: { videoId: (u.searchParams.get("playlistId")[5] + n).padEnd(11, "z"), videoPublishedAt: new Date(NOW - (i === 2 ? 30 : i + 1) * 864e5).toISOString() } })) });
    if (name === "videos") return Response.json({ items: u.searchParams.get("id").split(",").map(id => video(id, id[0], Number(id[1]) || 1, id[1] === "2" && id[0] === "b" ? 1280 : 405)) });
    if (name === "search") return Response.json({ items: [{ id: { videoId: "s1zzzzzzzzz" } }] });
    if (name === "key") return Response.json({ data: { usage_monthly: 20 } });
    const b = JSON.parse(init.body), k = b.response_format.json_schema.name; return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify((answers[k] || (() => ({ keep: [1, 2, 3, 4, 5] })))(b)) } }] });
  };
  return { env, calls, n: k => calls.filter(c => c[0] === k).length };
}
const plan = o => () => ({ kind: "shorts", name: "IA", minutes: 0, songs: [], searches: ["ia"], order: "relevance", days: 0, language: "", channels: [], message: "", sources: "mix", ...o });
const follow = (env, ...cs) => putDocs(env, cs.map(c => ({ kind: "source", id: UC(c), at: 1, data: { name: c, uploads: "UU" + c.repeat(22), on: true } })));

test("añadir un canal por @, enlace o vídeo", async () => {
  const w = await world(); for (const t of ["@canala", "https://www.youtube.com/@canala/shorts", "https://youtube.com/channel/" + UC("a"), "https://youtu.be/a1zzzzzzzzz"]) assert.equal((await findChannel(w.env, t)).name, "Canal A", t);
  await assert.rejects(findChannel(w.env, "@nadie"), /No encuentro/); await assert.rejects(findChannel(w.env, "hola"), /Escribe el @/); assert.equal(w.n("search"), 0);
});
test("novedades de los canales: solo shorts recientes, sin gastar búsquedas y sin repetir trabajo", async () => {
  const w = await world(); await follow(w.env, "a", "b", "r"); assert.deepEqual(await refreshSources(w.env, 20, NOW), { checked: 3, added: 3 }); assert.deepEqual((await freshVideos(w.env, 7, NOW)).map(o => o.id.slice(0, 2)).sort(), ["a1", "a2", "b1"]);
  assert.deepEqual(await refreshSources(w.env, 20, NOW + 60e3), { checked: 0, added: 0 }); assert.equal(w.n("search"), 0);
  await putDocs(w.env, [{ kind: "source", id: UC("a"), at: 2, data: { name: "a", uploads: "UUa", on: false } }]); assert.deepEqual((await freshVideos(w.env, 7, NOW)).map(o => o.id.slice(0, 2)), ["b1"]);
});
test("listas con fuentes: mezcla, solo canales o ninguna", async () => {
  const fresh = [video("a1zzzzzzzzz", "a"), video("b1zzzzzzzzz", "b", 20)].map(v => ({ id: v.id, title: v.snippet.title, channel: v.snippet.channelTitle, date: v.snippet.publishedAt, sec: 55, short: true })), ctx = { taste: [], note: "", langs: [], model: "m", minutes: 0, now: NOW, fresh };
  const go = async p => { const c = []; const yt = async (n, q) => { c.push(n); return n === "search" ? { items: [{ id: { videoId: "s1zzzzzzzzz" } }] } : { items: q.id.split(",").map(id => video(id, "s")) } }, ask = async r => ({ data: r.name === "plan" ? plan(p)() : { keep: [1, 2, 3] } }); return [(await buildList({ ask, yt }, "x", ctx)).items.map(i => i.options[0].id.slice(0, 2)), c.filter(x => x === "search").length] };
  assert.deepEqual(await go({}), [["a1", "b1", "s1"], 1]); assert.deepEqual(await go({ sources: "only", searches: [], days: 7 }), [["a1"], 0]); assert.deepEqual(await go({ sources: "no" }), [["s1"], 1]);
});
test("informativo: sale una vez al día, a su hora", async () => {
  const w = await world(), s = { on: true, days: [1, 2, 3, 4, 5], at: "07:30", minutes: 12, request: "Novedades de IA" }; assert.equal(await startMorning(w.env, NOW), "no toca"); await putDocs(w.env, [{ kind: "schedule", id: "manana", at: 1, data: s }]);
  assert.equal(await startMorning(w.env, Date.parse("2026-12-24T04:00:00Z")), "no toca"); assert.equal((await tick(w.env, NOW)).morning, "manana-2026-12-24"); assert.equal(await startMorning(w.env, NOW + 18e5), "no toca"); assert.equal(w.env.started.length, 1);
  const d = await getDoc(w.env, "program", "manana-2026-12-24"); assert.equal(d.data.title, "Informativo del jueves 24 de diciembre"); assert.deepEqual([d.data.state, d.data.minutes, d.data.videos], ["working", 12, []]);
  w.env.MONTHLY_LIMIT_USD = "15"; assert.equal(await startMorning(w.env, Date.parse("2026-12-25T06:00:00Z")), "límite"); assert.match((await getDoc(w.env, "schedule", "manana")).data.problem, /20\.00 \$ y el límite es 15/); assert.equal(w.env.started.length, 1);
});
test("el informativo elige sus vídeos con las mismas reglas que la web", async () => {
  const w = await world({ plan: plan({}) }); await follow(w.env, "a"); await refreshSources(w.env, 20, NOW); const v = await chooseVideos(w.env, { request: "IA", minutes: 12, taste: [], langs: ["es"], note: "", model: "m", today: NOW }); assert.deepEqual(v.map(x => x.id.slice(0, 2)), ["a1", "a2", "s1"]); assert.ok(v[0].channel && v[0].sec);
  await assert.rejects(chooseVideos((await world({ plan: plan({ kind: "songs", songs: [{ artist: "A", title: "B" }] }) })).env, { request: "música", minutes: 5, taste: [], today: NOW }), /tema, no sobre música|canciones/);
});
test("canal de podcast: privado, con el audio por trozos", async () => {
  const w = await world(), t = await feedToken(CODE), go = (p, h = {}, method) => app.fetch(new Request("https://x.dev" + p, { headers: h, method }), w.env); await w.env.AUDIO.put("programa/manana-1.mp3", new Uint8Array(500));
  await putDocs(w.env, [{ kind: "program", id: "manana-1", at: 1, data: { show: "manana", state: "ready", title: "Uno", readyAt: NOW, seconds: 60, bytes: 500, videos: [{ id: "a1zzzzzzzzz", channel: "Canal A" }], chapters: [{ title: "Cap", start: 0, videos: ["a1zzzzzzzzz"], checks: [{ sources: [{ title: "BOE", url: "https://boe.es" }] }] }] } }, { kind: "program", id: "otro", at: 1, data: { state: "ready", title: "Privado", readyAt: NOW, chapters: [], videos: [] } }]);
  const xml = await (await go(`/podcast/${t}.xml`)).text(); assert.ok(xml.includes("<title>Uno</title>") && xml.includes("Vídeo: Canal A") && xml.includes("https://boe.es") && !xml.includes("Privado<")); assert.equal((await go(`/podcast/${"0".repeat(40)}.xml`)).status, 404);
  assert.equal((await go(`/podcast/${t}/manana-1.mp3`, { Range: "bytes=0-1" })).status, 206); assert.equal((await go(`/podcast/${t}/manana-1.mp3`, {}, "HEAD")).headers.get("Content-Length"), "500");
  const cookie = { Cookie: "acceso=" + await accessToken(CODE) }; assert.equal((await (await go("/api/podcast", cookie)).json()).url, `https://x.dev/podcast/${t}.xml`); assert.equal((await go("/api/podcast")).status, 401);
});
test("cada madrugada se olvida lo que tiene más de 29 días", async () => {
  const w = await world(), night = Date.parse("2026-12-24T23:10:00Z"); await putDocs(w.env, [{ kind: "program", id: "viejo", at: 1, data: { createdAt: night - 30 * 864e5 } }, { kind: "program", id: "nuevo", at: 1, data: { createdAt: night - 5 * 864e5 } }]);
  await tick(w.env, night); assert.equal(await getDoc(w.env, "program", "viejo"), null); assert.ok(await getDoc(w.env, "program", "nuevo"));
});
