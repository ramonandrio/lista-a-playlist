// Orden aleatorio de una lista: lo que se ve es lo que suena. El azar está fijado para que cada mezcla sea siempre la misma.
import { ask, box, expect, test, tiny } from "./helpers.js";
const keys = page => page.locator("main .rows > li .open").evaluateAll(els => els.map(e => e.dataset.key.replace("open-", ""))), sorted = list => [...list].sort();
const log = page => page.evaluate(() => window.__yt?.log ?? []), mix = page => page.getByRole("button", { name: "Aleatorio" }), player = page => page.locator(".player"), luck = (page, n) => page.evaluate(n => { Math.random = () => n }, n);
const list = async (page, text = "canciones tranquilas") => { await page.addInitScript(() => { Math.random = () => .99 }); await ask(page, text); await expect(mix(page)).toBeEnabled({ timeout: 15_000 }); await expect.poll(async () => (await log(page)).length).toBeGreaterThan(0) };

test("sin nada sonando: mezcla a la vista y empieza por la primera; se recuerda, y al acabar empieza en otro orden", async ({ page }) => {
  await list(page); await player(page).getByRole("button", { name: "Cerrar" }).click(); const before = await keys(page), n = before.length; await expect(mix(page)).toHaveAttribute("aria-pressed", "false");
  await mix(page).click(); await expect(mix(page)).toHaveAttribute("aria-pressed", "true"); const after = await keys(page); expect(after).not.toEqual(before); expect(sorted(after)).toEqual(sorted(before)); await expect.poll(async () => (await log(page)).at(-1)).toBe(after[0]); await expect(player(page)).toContainText(`1 de ${n}`); expect(await tiny(page)).toEqual([]);
  await page.waitForTimeout(400); await page.reload(); await expect(mix(page)).toHaveAttribute("aria-pressed", "true"); expect(await keys(page)).toEqual(after); await luck(page, .5);
  await page.locator("main .btn.sun").click(); for (let k = 0; k < n; k++){ await expect.poll(async () => (await log(page)).at(-1)).toBe(after[k]); await expect.poll(() => page.evaluate(() => window.__yt.player.state)).toBe(1); await page.evaluate(() => window.__yt.end()) }
  await expect(page.locator("main .btn.sun")).toHaveText("Escuchar"); await page.locator("main .btn.sun").click(); const again = await keys(page); expect(again).not.toEqual(after); await expect.poll(async () => (await log(page)).at(-1)).toBe(again[0]);
  await mix(page).click(); expect(await keys(page)).toEqual(before);
});
test("mientras suena: no se corta, lo que suena pasa a ser lo primero y al quitarlo vuelve a su sitio", async ({ page }) => {
  await list(page); const before = await keys(page), n = before.length; await page.locator("main .rows > li .open").nth(1).click(); await expect.poll(async () => (await log(page)).at(-1)).toBe(before[1]); const heard = (await log(page)).length;
  await mix(page).click(); const after = await keys(page); expect(after[0]).toBe(before[1]); expect(after).not.toEqual(before); await expect(player(page)).toContainText(`1 de ${n}`); await page.waitForTimeout(300); expect((await log(page)).length).toBe(heard);
  await player(page).getByRole("button", { name: "Siguiente" }).click(); await expect.poll(async () => (await log(page)).at(-1)).toBe(after[1]);
  await mix(page).click(); expect(await keys(page)).toEqual(before); await expect(player(page)).toContainText(`${before.indexOf(after[1]) + 1} de ${n}`); await page.waitForTimeout(300); expect((await log(page)).length).toBe(heard + 1);
});
test("en resumen hablado: al mezclar se preparan los dos que van ahora detrás", async ({ page }) => {
  const asked = []; await page.route("**/api/voice", r => { asked.push(r.request().postDataJSON().id); return r.continue() }); await list(page, "Novedades de IA"); await page.getByRole("button", { name: "Resumen en español" }).click(); await expect.poll(() => page.evaluate(() => { const a = document.querySelector("audio"); return !a.paused && !a.loop })).toBe(true); await expect.poll(() => asked.length).toBeGreaterThanOrEqual(3);
  await mix(page).click(); const after = await keys(page); await expect.poll(() => [after[1], after[2]].every(k => asked.includes(k))).toBe(true); await expect(page.locator(".mini")).toContainText("1 de "); await page.locator(".mini").getByRole("button", { name: "Siguiente" }).click(); await expect(page.locator("main .rows > li").nth(1)).toHaveClass(/now/);
});
test("cabe en un móvil estrecho, y con dos canciones no sale", async ({ page }) => {
  await list(page); await page.locator("main .rows > li .open").nth(2).click(); await player(page).getByRole("button", { name: "Cerrar" }).click(); await expect(page.locator("main .btn.sun")).toContainText("Seguir por el 3 de");
  for (const width of [320, 393]){ await page.setViewportSize({ width, height: 662 }); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); const [a, b] = [await box(page.locator("main .btn.sun")), await box(mix(page))]; expect(b.x).toBeGreaterThanOrEqual(a.x + a.width - 1); expect(b.x + b.width).toBeLessThanOrEqual(width) }
  await page.goto("/#/pegar"); await page.getByRole("textbox", { name: "Canciones" }).fill("1. Rosalía - Malamente\n2. Radiohead - No Surprises"); await page.getByRole("button", { name: /^Buscar/ }).click(); await expect(page.locator("main .rows > li")).toHaveCount(2); await expect(mix(page)).toHaveCount(0);
});
