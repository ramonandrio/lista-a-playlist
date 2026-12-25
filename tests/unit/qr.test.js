import test from "node:test";
import assert from "node:assert/strict";
import { qr } from "../../app/js/core/qr.js";
test("QR: tamaño según el texto, esquinas en su sitio y siempre igual", () => {
  const link = "https://sintonia.ramon-andrio.workers.dev/#/entrar/0123456789abcdef0123456789abcdef", m = qr(link);
  assert.equal(qr("Hola").length, 21); assert.equal(m.length, 37); assert.ok(m.every(r => r.length === 37)); assert.deepEqual(qr(link), m); assert.notDeepEqual(qr(link.replace("0", "1")), m);
  for (const [x, y] of [[0, 0], [30, 0], [0, 30]]){ assert.deepEqual(m[y].slice(x, x + 7), Array(7).fill(true)); assert.deepEqual(m[y + 1].slice(x, x + 7), [true, false, false, false, false, false, true]); assert.equal(m[y + 3][x + 3], true) }
  assert.throws(() => qr("x".repeat(135)));
});
