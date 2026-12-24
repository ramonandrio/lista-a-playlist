// Qué significa «hecho» en el modo coche y el temporizador (tarea 1.13).
// Se entra por el cambio de dirección y no con goto: recargar la página borraría lo que suena.
import { ask, box, expect, test } from "./helpers.js";

const rows = page => page.locator("main .rows > li");
// Los botones del coche están dentro de main; el reproductor de vídeo tiene los suyos, con los mismos nombres.
const inCar = page => page.locator("main");
const playPause = page => inCar(page).getByRole("button", { name: /^(Pausar|Reproducir)$/ });
const list = async (page) => { await ask(page, "Novedades de IA"); await expect(rows(page).first()).toBeVisible({ timeout: 15_000 }); await expect(page.locator("main .btn.sun")).toBeEnabled() };
const goTo = async (page, hash) => { await page.evaluate(h => { location.hash = h }, hash) };
const car = async page => { await goTo(page, "#/coche"); await expect(page.locator("main .car")).toBeVisible(); await expect(playPause(page)).toBeVisible() }; // la lista también tiene un «Pausar»: hay que esperar al coche
const sounding = page => page.evaluate(() => window.__yt.log.length);

test("(1.13) coche: tres botones de al menos 110 × 110 px, y «Me gusta» y «Salir» debajo", async ({ page }) => {
  await list(page); await car(page);
  for (const name of ["Anterior", "Siguiente"]){ const s = await box(inCar(page).getByRole("button", { name, exact: true })); expect(s.width, name).toBeGreaterThanOrEqual(110); expect(s.height, name).toBeGreaterThanOrEqual(110) }
  const middle = await box(playPause(page)); expect(middle.width).toBeGreaterThanOrEqual(110); expect(middle.height).toBeGreaterThanOrEqual(110);
  const like = await box(inCar(page).getByRole("button", { name: "Me gusta" })), exit = await box(inCar(page).getByRole("button", { name: "Salir" }));
  expect(like.y).toBeGreaterThan(middle.y + middle.height - 1); expect(exit.y).toBeGreaterThan(middle.y + middle.height - 1);
});

test("(1.13) coche: Siguiente cambia lo que suena", async ({ page }) => {
  await list(page); await car(page); await expect(inCar(page)).toContainText("1 de");
  const before = await sounding(page); await inCar(page).getByRole("button", { name: "Siguiente", exact: true }).click();
  await expect.poll(() => sounding(page)).toBe(before + 1); await expect(inCar(page)).toContainText("2 de");
});

test("(1.13) coche: con un vídeo sonando, el reducido se ve y no tapa ningún botón", async ({ page }) => {
  await list(page); await car(page); await expect(page.locator(".player .frame")).toBeVisible();
  const player = await box(page.locator(".player")), buttons = await inCar(page).getByRole("button").all();
  expect(buttons.length).toBeGreaterThan(3);
  for (const b of buttons){
    const s = await box(b), apart = s.y + s.height <= player.y + 1 || s.y >= player.y + player.height - 1;
    expect(apart, await b.innerText()).toBe(true);
  }
});

test("(1.13) coche: «Pasar a resúmenes en español» deja el vídeo y pasa a la voz", async ({ page }) => {
  await list(page); await car(page); await inCar(page).getByRole("button", { name: "Pasar a resúmenes en español" }).click();
  await expect(inCar(page).getByRole("button", { name: "Pasar a resúmenes en español" })).toHaveCount(0); await expect(page.locator(".player")).toBeHidden();
});

test("(1.13) temporizador: apaga lo que suena a los 15 minutos, sin esperar de verdad", async ({ page }) => {
  await page.clock.install(); await list(page);
  await page.getByRole("button", { name: "Resumen en español" }).click(); await goTo(page, "#/sonando");
  await page.getByRole("button", { name: "Apagar en…" }).click(); await page.getByRole("button", { name: "15 minutos" }).click();
  await expect(page.getByRole("button", { name: /15 min/ })).toBeVisible();
  await page.clock.fastForward("14:30"); await expect(page.getByRole("button", { name: /1 min/ })).toBeVisible(); await expect(page.getByRole("heading", { name: "Novedades de IA" })).toBeVisible();
  await page.clock.fastForward("01:00"); await expect(page.getByRole("heading", { name: "No suena ningún resumen" })).toBeVisible();
});

test("(1.13) temporizador: «Al acabar este» para al pasar al siguiente", async ({ page }) => {
  await list(page);
  await page.getByRole("button", { name: "Resumen en español" }).click(); await goTo(page, "#/sonando");
  await page.getByRole("button", { name: "Apagar en…" }).click(); await page.getByRole("button", { name: "Al acabar este" }).click();
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No suena ningún resumen" })).toBeVisible();
});

test("(1.13) temporizador: «Al acabar este» en el último no corta lo que se ponga después", async ({ page }) => {
  await list(page); const left = () => page.evaluate(async () => (await import("/js/sleep.js")).sleep.left());
  await page.evaluate(async () => { const { docs } = await import("/js/session.js"), [{ id, data }] = docs.list("list"), pb = await import("/js/playback.js"); pb.start("list", id, { key: data.items.filter(i => i.on).at(-1).key }) }); await expect.poll(() => page.evaluate(() => window.__yt.log.length)).toBe(2);
  await page.evaluate(async () => (await import("/js/sleep.js")).sleep.set({ after: "item" })); expect(await left()).toBe("item"); await page.evaluate(() => window.__yt.end()); await expect.poll(left).toBe(null); await expect(page.locator(".player")).toBeHidden();
});
