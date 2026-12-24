import test from "node:test";
import assert from "node:assert/strict";
import { ago, chunk, clock, longTime, parseSongs, seconds, videoIdFrom, words } from "../../app/js/core/text.js";
import { findSong, searchShorts } from "../../app/js/core/youtube.js";
import { merged, tasteText } from "../../app/js/core/taste.js";
import { buildList, rank } from "../../app/js/core/planner.js";
import { AIError } from "../../app/js/core/reply.js";
import { decodeList, encodeList } from "../../app/js/core/share.js";

test("texto", () => {
  assert.deepEqual(parseSongs("1. Rosalía - Malamente\n2) Radiohead - No Surprises\n99 Luftballons\n7 Years\n- Nada\n1. Rosalía - Malamente\n\n"), ["Rosalía - Malamente", "Radiohead - No Surprises", "99 Luftballons", "7 Years", "Nada"]);
  for (const u of ["https://youtu.be/dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3", "https://youtube.com/shorts/dQw4w9WgXcQ?x=1"]) assert.equal(videoIdFrom(u), "dQw4w9WgXcQ");
  assert.equal(videoIdFrom("Queen - A"), null); assert.equal(seconds("PT1H2M3S"), 3723); assert.equal(seconds("P0D"), 0); assert.equal(longTime(5280), "1 h 28 min"); assert.equal(clock(3723), "1:02:03"); assert.equal(clock(68.9), "1:08");
  const now = new Date("2026-12-24T10:00:00").getTime(); assert.equal(ago("2026-12-24T00:30:00", now), "hoy"); assert.equal(ago("2026-12-23T23:00:00", now), "ayer"); assert.equal(ago("2026-12-20T10:00:00", now), "hace 4 días"); assert.match(ago("2025-12-01T10:00:00", now), /2025/);
  const long = "Primera frase. Segunda frase algo más larga. ¿Tercera? Cuarta y última."; for (const c of chunk(long, 45)) assert.ok(c.length <= 45, c); assert.equal(chunk(long, 45).join(" "), long); assert.equal(chunk("a".repeat(100), 30).join("").length, 100); assert.equal(words("Hola, ¿qué tal? 3 cosas"), 5);
});
test("gustos: lo dicho manda sobre lo deducido", () => {
  assert.equal(merged({ v: -2 }, 1), -2); assert.equal(merged({ v: 1 }, -1), -1); assert.equal(merged({ v: 2 }, -2), -2); assert.equal(tasteText([]), "");
  assert.match(tasteText([{ v: 2, short: true, t: "Noticias", c: "Canal A" }, { v: -1, t: "Queen - A" }], "Nada de bebés"), /own words:\nNada de bebés[\s\S]*Liked:\n- \[short\] Noticias \| Canal A[\s\S]*Skipped early \(weak signal\):\n- \[song\] Queen - A/);
});
// YouTube de mentira: cada búsqueda devuelve 10 shorts de 50 s; los de una canción duran 62 min (disco) y 4 min.
function tube(){
  const calls = [], video = (id, d, w = 405, h = 720) => ({ id, snippet: { title: "T " + id, channelTitle: id[0] === "b" ? "Bebés" : "Canal", publishedAt: "2026-12-20T10:00:00Z", thumbnails: {} }, contentDetails: { duration: d }, player: { embedWidth: String(w), embedHeight: String(h) } });
  const yt = async (name, p) => {
    calls.push([name, p]);
    if (name === "search") return p.q.includes("#shorts") ? { nextPageToken: "p" + calls.length, items: Array.from({ length: 10 }, (_, i) => ({ id: { videoId: (p.q[0] + (p.pageToken || "0") + "_" + i).padEnd(11, "x") } })) } : p.q.includes("Nada") ? { items: [] } : { items: ["L", "S"].map(k => ({ id: { videoId: (k + p.q.replace(/\W/g, "")).slice(0, 11).padEnd(11, "x") } })) };
    return { items: p.id.split(",").map(id => id[0] === "L" ? video(id, "PT1H2M", 720, 405) : id[0] === "S" ? video(id, "PT4M", 720, 405) : id.endsWith("_9xxxxx") || id.includes("_9") ? video(id, "PT50S", 720, 405) : video(id, "PT50S")) };
  };
  return { yt, calls, searches: () => calls.filter(c => c[0] === "search") };
}
const ctx = { taste: [], note: "", langs: ["es", "en"], model: "m", minutes: 0, now: Date.parse("2026-12-24T10:00:00Z") };
test("canción: evita el disco entero; enlace: no gasta búsqueda", async () => {
  const t = tube(), r = await findSong(t.yt, "Queen - A"); assert.equal(r.options[r.sel].sec, 240); const n = t.searches().length; await findSong(t.yt, "https://youtu.be/dQw4w9WgXcQ"); assert.equal(t.searches().length, n);
});
test("shorts: mezcla búsquedas, quita horizontales y sigue por donde iba", async () => {
  const t = tube(), want = { queries: ["abogados IA", "legaltech"], order: "relevance", days: 7, lang: "", channels: [] }, one = await searchShorts(t.yt, want, null, { now: ctx.now });
  assert.equal(one.options.length, 18); assert.deepEqual(one.options.slice(0, 2).map(o => o.id[0]), ["a", "l"]); assert.equal(t.searches()[0][1].publishedAfter, "2026-12-17T00:00:00.000Z");
  const two = await searchShorts(t.yt, want, one.state); assert.equal(t.searches().length, 3); assert.equal(two.options.length, 9); assert.equal((await searchShorts(t.yt, want, { next: ["", ""], turn: 0 })).state, null);
});
const model = plan => { const seen = []; return { seen, ask: async r => { seen.push(r); return { data: r.name === "plan" ? { kind: "shorts", name: "IA", minutes: 0, songs: [], searches: ["ia"], order: "relevance", days: 0, language: "", channels: [], message: "", ...plan } : { keep: r.text.match(/^\d+\. /gm).map((_, i) => i + 1).reverse() } } } } };
test("lista de 12 minutos de shorts: 14 vídeos y las búsquedas justas", async () => {
  const t = tube(), m = model({ minutes: 12, searches: ["ia #shorts"] }), l = await buildList({ ask: m.ask, yt: t.yt }, "shorts de IA, 12 minutos", ctx); assert.equal(l.items.length, 14); assert.equal(t.searches().length, 2); assert.equal(l.items[0].options[0].id.slice(0, 4), "i0_8"); assert.ok(m.seen[1].text.includes("Request: shorts de IA, 12 minutos"));
});
test("lista de 90 minutos de canciones: para en cuanto llega", async () => {
  const t = tube(), m = model({ kind: "songs", minutes: 90, songs: [{ artist: "Nada", title: "x" }, ...Array.from({ length: 30 }, (_, i) => ({ artist: "Art" + i, title: "T" + i }))] }), got = []; const l = await buildList({ ask: m.ask, yt: t.yt }, "x", ctx, (k, d) => k === "item" && got.push(d)); assert.equal(l.items.length, 22); assert.equal(got.length, 22); assert.equal(t.searches().length, 24);
});
test("el dial decide la duración si la petición no la dice", async () => {
  const t = tube(), m = model({}); const l = await buildList({ ask: m.ask, yt: t.yt }, "shorts de IA", { ...ctx, minutes: 5 }); assert.equal(l.minutes, 5); assert.equal(l.items.length, 6); assert.match(m.seen[0].text, /chosen on the page: 5 minutes/);
});
test("no repite lo ya visto, y si el modelo falla ordena por canales y avisa", async () => {
  const options = [{ id: "1", title: "a", channel: "Bebés", date: "", views: 0, sec: 50 }, { id: "2", title: "b", channel: "Canal", date: "", views: 0, sec: 50 }], r = await rank(async () => { throw new AIError("credit", "Sin saldo.", true) }, options, "x", { ...ctx, taste: [{ id: "9", short: true, c: "Bebés", v: -2 }] });
  assert.deepEqual(r.keep.map(o => o.id), ["2"]); assert.deepEqual(r.drop.map(o => o.id), ["1"]); assert.match(r.warn, /Sin saldo/);
  const t = tube(), m = model({}), seen = "i0_0".padEnd(11, "x"), l = await buildList({ ask: m.ask, yt: t.yt }, "x", { ...ctx, taste: [{ id: seen, short: true, t: "T", c: "Canal", v: 1 }] }); assert.ok(!l.items.some(i => i.options[0].id === seen));
});
test("petición que no es una lista, y parar a mitad", async () => {
  const t = tube(); await assert.rejects(buildList({ ask: model({ kind: "none", message: "Solo listas." }).ask, yt: t.yt }, "x", ctx), /Solo listas/); await assert.rejects(buildList({ ask: async () => ({ data: { kind: "shorts", searches: [] } }), yt: t.yt }, "x", ctx), /lista válida/);
  const stop = new AbortController(); await assert.rejects(buildList({ ask: model({}).ask, yt: t.yt }, "x", ctx, k => k === "step" && stop.abort(), stop.signal), { name: "AbortError" });
});
test("compartir una lista en un enlace", async () => {
  const items = Array.from({ length: 30 }, (_, i) => ({ id: ("v" + i).padEnd(11, "x"), title: "Título con ñ & «comillas» " + i, channel: "Canal " + i, sec: 50.4 })), code = await encodeList({ name: "Lista de prueba", kind: "shorts", items }), back = await decodeList(code);
  assert.match(code, /^[\w-]+$/); assert.ok(code.length < 2000, String(code.length)); assert.equal(back.name, "Lista de prueba"); assert.equal(back.items.length, 30); assert.equal(back.items[3].title, items[3].title); assert.equal(back.items[0].sec, 50); assert.equal(await decodeList("roto"), null); assert.equal(await decodeList(code.slice(5)), null);
});
test("nombre de una lista de canciones pegada", async () => {
  const { songNames } = await import("../../app/js/core/names.js"), rows = (...q) => q.map(x => ({ q: x, sel: 0, options: [{ title: "Tema", channel: "Rick - Topic" }] })), first = (...q) => songNames(rows(...q), new Date("2026-12-24"))[0];
  assert.equal(first("Queen - Bohemian Rhapsody", "queen - Radio Ga Ga"), "Lo mejor de Queen"); assert.equal(first("Rosalía - Malamente", "Iggy Pop - Lust for Life"), "Rosalía e Iggy Pop"); assert.equal(first("Malamente - Rosalía", "Despechá - Rosalía", "No Surprises - Radiohead"), "Rosalía y Radiohead"); assert.equal(first("A1 - x", "B1 - y", "C1 - z", "D1 - w", "B1 - q"), "B1, A1 y más"); assert.equal(first("https://youtu.be/dQw4w9WgXcQ"), "Lo mejor de Rick");
});
