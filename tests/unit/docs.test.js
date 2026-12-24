import test from "node:test";
import assert from "node:assert/strict";
import { fakeD1 } from "../fakes/d1.js";
import { putDocs, docsSince } from "../../worker/store.js";
import { createDocs } from "../../app/js/core/docs.js";

const memory = (docs = [], pending = [], since = 0) => ({ saved: new Map(), load: async () => ({ docs, pending, since }), save(d, p){ this.saved.set(d.kind + "/" + d.id, p) }, clean(k){ this.saved.set(k, false) }, cursor(){} });
function server(){ // el mismo código que usará el servidor de verdad
  const env = { DB: fakeD1() }; let down = false;
  const send = async (method, path, body) => { if (down) throw new Error("sin conexión"); if (method === "POST"){ await putDocs(env, JSON.parse(JSON.stringify(body.docs))); return {} } return docsSince(env, Number(new URL(path, "http://x").searchParams.get("since"))) };
  return { send, down: v => { down = v } };
}
test("dos dispositivos se ponen de acuerdo", async () => {
  const s = server(); let t = 1000; const now = () => t, phone = createDocs({ disk: memory(), send: s.send, now, wait: 1e9 }), mac = createDocs({ disk: memory(), send: s.send, now, wait: 1e9 });
  phone.put("list", "a", { name: "IA" }); await phone.sync(); await mac.sync(); assert.equal(mac.get("list", "a").name, "IA");
  t = 2000; phone.put("list", "a", { name: "del móvil" }); t = 3000; mac.put("list", "a", { name: "del ordenador" }); // cambian a la vez: gana el último
  await mac.sync(); await phone.sync(); await mac.sync(); assert.equal(phone.get("list", "a").name, "del ordenador"); assert.equal(mac.get("list", "a").name, "del ordenador");
  t = 4000; mac.remove("list", "a"); await mac.sync(); const seen = []; phone.subscribe(k => seen.push(...k)); await phone.sync(); assert.equal(phone.get("list", "a"), null); assert.deepEqual(seen, ["list"]); assert.equal(phone.list("list").length, 0);
});
test("sin conexión no se pierde nada", async () => {
  const s = server(), a = createDocs({ disk: memory(), send: s.send, wait: 1e9 }), b = createDocs({ disk: memory(), send: s.send, wait: 1e9 });
  s.down(true); a.put("taste", "v1", { v: 2 }); await assert.rejects(a.sync()); assert.equal(a.pendingCount(), 1);
  s.down(false); await a.sync(); assert.equal(a.pendingCount(), 0); await b.sync(); assert.deepEqual(b.get("taste", "v1"), { v: 2 });
});
test("lo que cambia mientras se envía sigue pendiente", async () => {
  const s = server(); let a; const slow = async (m, p, b) => { if (m === "POST" && b.docs[0].data.n === 1) a.put("pref", "g", { n: 2 }); return s.send(m, p, b) };
  a = createDocs({ disk: memory(), send: slow, wait: 1e9 }); a.put("pref", "g", { n: 1 }); await a.sync(); assert.equal(a.pendingCount(), 0);
  const b = createDocs({ disk: memory(), send: s.send, wait: 1e9 }); await b.sync(); assert.deepEqual(b.get("pref", "g"), { n: 2 });
});
test("al abrir recupera lo guardado y lo pendiente", async () => {
  const s = server(), a = createDocs({ disk: memory([{ kind: "list", id: "x", at: 5, gone: false, data: { name: "X" } }], ["list/x", "list/borrada"]), send: s.send, wait: 1e9 });
  await a.open(); assert.equal(a.get("list", "x").name, "X"); assert.equal(a.pendingCount(), 1); await a.sync(); const b = createDocs({ disk: memory(), send: s.send, wait: 1e9 }); await b.sync(); assert.equal(b.get("list", "x").name, "X");
});
test("sync() no termina hasta que lo pendiente está subido, aunque ya hubiera otra en marcha", async () => {
  const sent = []; let free; const gate = new Promise(r => { free = r });
  const docs = createDocs({ disk: { load: async () => ({ docs: [], pending: [], since: 0 }), save(){}, clean(){}, cursor(){} }, wait: 1e6, send: async (method, path, body) => { if (method === "POST"){ sent.push(...body.docs.map(d => d.id)); return { saved: 1 } } await gate; return { docs: [], seq: 1, more: false } } });
  await docs.open(); const first = docs.sync(); await new Promise(r => setTimeout(r, 5)); docs.put("list", "nueva", { name: "x" }); const second = docs.sync(); assert.equal(docs.sync(), second); free(); await first; await second; assert.deepEqual(sent, ["nueva"]); assert.equal(docs.pendingCount(), 0);
});
