import test from "node:test";
import assert from "node:assert/strict";
import { cleanSearches, evidence, tune } from "../../app/js/core/tune.js";
import { buildList } from "../../app/js/core/planner.js";
const row = (id, by, on = true) => ({ key: id, on, sel: 0, options: [{ id, by, title: "Vídeo " + id }] }), votes = { a: 2, b: 1, c: -1, d: -2 }, voteOf = id => votes[id];
const lists = [{ items: [row("a", "uno"), row("b", "uno"), row("c", "dos"), row("d", "dos", false), row("e", "dos", false), row("f", "uno"), row("g")] }];

test("cuenta a cada búsqueda lo suyo", () => {
  const text = evidence(["uno", "dos"], lists, voteOf);
  assert.match(text, /1\. "uno": 3 videos, 3 still in the lists\n   liked \(1\): Vídeo a\n   finished \(1\): Vídeo b\n2\. "dos": 3 videos, 1 still/); assert.match(text, /skipped early \(1\): Vídeo c\n   disliked \(1\): Vídeo d\n   discarded before reaching the person \(1\): Vídeo e/); assert.doesNotMatch(text, /Vídeo g/);
});
test("las búsquedas se limpian: tres como mucho, sin repetir y sin signos", () => { assert.deepEqual(cleanSearches([" «ia»  hoy ", "ia hoy", "#ai", "", "b", "c"]), ["ia hoy", "ai", "b"]); assert.deepEqual(cleanSearches(null), []) });
test("afinar: manda lo que ha pasado y dice si no cambia nada", async () => {
  let sent; const ask = answer => async r => { sent = r; return { data: answer } };
  assert.deepEqual(await tune(ask({ searches: ["uno", "tres"], why: "Cambio la segunda." }), { model: "m", langs: ["es"], request: "IA", queries: ["uno", "dos"], lists, voteOf }), { searches: ["uno", "tres"], why: "Cambio la segunda.", same: false }); assert.equal(sent.name, "tune"); assert.match(sent.text, /Request: IA[\s\S]*Spanish[\s\S]*liked \(1\)/);
  assert.equal((await tune(ask({ searches: ["uno"], why: "" }), { queries: ["uno"], lists: [], voteOf })).same, true); await assert.rejects(tune(ask({ searches: [] }), { queries: ["uno"], lists: [], voteOf }), /búsquedas válidas/);
});
test("repetir con un plan hecho no vuelve a pensarlo, ni repite vídeos, y apunta de qué búsqueda viene cada uno", async () => {
  const asked = [], steps = [], video = id => ({ id, snippet: { title: id, channelTitle: "C", publishedAt: "2026-12-24T00:00:00Z" }, contentDetails: { duration: "PT1M" }, player: { embedWidth: "405", embedHeight: "720" } });
  const yt = async (name, p) => name === "search" ? { items: (p.q.startsWith("uno") ? ["v1", "v2"] : ["v2", "v3"]).map(id => ({ id: { videoId: id } })) } : { items: p.id.split(",").map(video) };
  const ask = async r => { asked.push([r.name, r.model]); return { data: { keep: [1, 2] } } }, want = { queries: ["uno", "dos"], order: "date", days: 7, lang: "", channels: [] };
  const l = await buildList({ ask, yt }, "IA", { taste: [], note: "", langs: ["es"], model: "barato", now: Date.now(), plan: { kind: "shorts", name: "IA", minutes: 0, songs: [], want, sources: "no" }, skip: ["v1"] }, (k, d) => k === "step" && steps.push(d));
  assert.deepEqual(asked, [["pick", "barato"]]); assert.ok(!steps.includes("Pensando la lista…")); assert.deepEqual(l.items.map(i => [i.options[0].id, i.options[0].by]), [["v2", "uno"], ["v3", "dos"]]); assert.equal(l.sources, "no");
});
