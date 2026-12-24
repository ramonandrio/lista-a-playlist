import test from "node:test";
import assert from "node:assert/strict";
import { restored, shuffled } from "../../app/js/core/order.js";
const item = (key, channel, on = true) => ({ key, on, sel: 0, options: [{ id: key, channel }] }), keys = list => list.map(i => i.key).join("");
const items = [item("a", "X"), item("b", "X"), item("c", "Y"), item("d", "Y", false), item("e", "Z"), item("f", "X"), item("g", "Z")];
test("aleatorio: no pierde ni repite nada, lo que suena va delante y lo apartado al final", () => {
  const seen = new Set();
  for (let n = 0; n < 200; n++){
    const out = shuffled(items, "e"); seen.add(keys(out)); assert.equal(out[0].key, "e"); assert.equal(out.at(-1).key, "d"); assert.equal([...keys(out)].sort().join(""), "abcdefg");
    // Solo hay dos seguidas del mismo canal si ya no queda nada de otro.
    const on = out.filter(i => i.on).map(i => i.options[0].channel); on.forEach((c, k) => { if (k && c === on[k - 1]) assert.ok(on.slice(k).every(x => x === c), on.join("")) });
  }
  assert.ok(seen.size > 20, "salen órdenes distintos"); assert.equal(keys(items), "abcdefg", "no toca la lista que recibe");
  assert.equal(shuffled(items, "d")[0].key, "d", "si suena una apartada, también va delante"); assert.deepEqual(shuffled([]), []);
});
test("volver al orden original: lo añadido después, al final", () => {
  const order = items.map(i => i.key); assert.equal(keys(restored([...shuffled(items), item("z", "Q")], order)), "abcdefgz"); assert.equal(keys(restored(items)), "abcdefg");
});
