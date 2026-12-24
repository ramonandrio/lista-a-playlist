import test from "node:test";
import assert from "node:assert/strict";
import { nextRun } from "../../app/js/core/schedule.js";

// 24 de diciembre de 2026 es jueves. En Madrid, la hora es UTC + 1.
const madrid = (hour, minute = 0) => Date.UTC(2026, 11, 24, hour - 1, minute);

test("hoy, si la hora aún no ha pasado", () => {
  assert.deepEqual(nextRun({ on: true, days: [4], at: "07:30" }, madrid(6)), { date: "2026-12-24", weekday: 4, ahead: 0, at: "07:30" });
});

test("hoy ya pasada: sale el día siguiente elegido", () => {
  assert.deepEqual(nextRun({ on: true, days: [4, 5], at: "07:30" }, madrid(9)), { date: "2026-12-25", weekday: 5, ahead: 1, at: "07:30" });
});

test("la misma hora exacta cuenta como pasada", () => {
  assert.equal(nextRun({ on: true, days: [4], at: "07:30" }, madrid(7, 30)).ahead, 7);
});

test("solo fines de semana: salta al sábado", () => {
  assert.deepEqual(nextRun({ on: true, days: [6, 7], at: "07:30" }, madrid(9)), { date: "2026-12-26", weekday: 6, ahead: 2, at: "07:30" });
});

test("ningún día elegido: no hay próximo", () => {
  assert.equal(nextRun({ on: true, days: [], at: "07:30" }, madrid(6)), null);
});

test("apagado: no hay próximo", () => {
  assert.equal(nextRun({ on: false, days: [1, 2, 3, 4, 5], at: "07:30" }, madrid(6)), null);
});
