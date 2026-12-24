import test from "node:test";
import assert from "node:assert/strict";
import { cleanMp3, joinMp3 } from "../../worker/mp3.js";

// MP3 de mentira: bloques MPEG-2 capa III de 24 kHz, mono, 48 kbps (144 bytes, 24 ms) con contenido vacío.
const block = () => { const b = new Uint8Array(144); b.set([0xff, 0xf3, 0x64, 0xc4]); return b };
const info = () => { const b = block(); [..."Info"].forEach((c, i) => { b[4 + 9 + i] = c.charCodeAt(0) }); return b };
const id3 = n => { const b = new Uint8Array(10 + n); b.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, n >> 7, n & 127]); return b };
const cat = (...a) => Uint8Array.from(a.flatMap(x => [...x]));
const voice = (n, extra = []) => cat(id3(200), info(), ...Array.from({ length: n }, block), extra);

test("quita etiquetas y cabecera de duración, y cuenta los segundos", () => {
  const c = cleanMp3(voice(100, [..."TAG"].map(x => x.charCodeAt(0)).concat(Array(125).fill(0))));
  assert.equal(c.frames, 100); assert.equal(c.bytes.length, 14400); assert.ok(Math.abs(c.seconds - 2.4) < 1e-9); assert.equal(c.rate, 24000); assert.equal(c.mono, true);
});
test("une los trozos con la duración total en la cabecera", () => {
  const j = joinMp3([cleanMp3(voice(100)), cleanMp3(voice(50)), cleanMp3(voice(25))]);
  assert.deepEqual(j.starts.map(x => +x.toFixed(3)), [0, 2.4, 3.6]); assert.ok(Math.abs(j.seconds - 4.2) < 1e-9);
  const v = new DataView(j.bytes.buffer); assert.equal(String.fromCharCode(...j.bytes.subarray(13, 17)), "Xing"); assert.equal(v.getUint32(21), 175); assert.equal(v.getUint32(25), j.bytes.length);
  assert.equal(cleanMp3(j.bytes).frames, 175); // y se puede volver a leer
});
test("avisa si las voces no encajan o el audio no vale", () => {
  const other = { ...cleanMp3(voice(10)), rate: 48000 };
  assert.throws(() => joinMp3([cleanMp3(voice(10)), other]), /formatos distintos/); assert.throws(() => cleanMp3(new TextEncoder().encode("{\"error\":1}")), /no es un MP3/);
});
