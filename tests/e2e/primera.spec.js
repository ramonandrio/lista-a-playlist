// La primera vez: la bienvenida con tres preguntas, entrar en otro dispositivo con un enlace de un solo uso, y el precio a la vista.
import { CODE, ask, expect, test, tiny } from "./helpers.js";
const fresh = async page => { const api = page.context().request, { docs } = await (await api.get("/api/sync?since=0")).json(), at = Math.max(Date.now(), ...docs.filter(d => d.kind === "pref").map(d => d.at)) + 1; await api.post("/api/sync", { data: { docs: [{ kind: "pref", id: "general", at, gone: true }] } }) }; // como si no hubiera entrado nunca
const rows = page => page.locator("main .rows > li"), box = page => page.getByRole("textbox", { name: "Tu petición" });

test("la primera vez: tres preguntas, y la primera lista suena sola; después ya no vuelve a salir", async ({ page }) => {
  await fresh(page); await page.goto("/"); await expect(page.getByRole("heading", { name: "Tu emisora, en dos minutos" })).toBeVisible(); await expect(page.locator("nav.tabs")).toBeHidden(); expect(await tiny(page)).toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Preparar mi primera lista" }).click(); await expect(page.locator("main")).toContainText("Cuéntame qué te interesa");
  await page.getByRole("textbox", { name: "¿Qué te interesa?" }).fill("Novedades de IA"); await page.getByRole("textbox", { name: "¿Sigues a alguien en YouTube?" }).fill("@dotcsv"); await page.getByRole("button", { name: "Añadir" }).click(); await expect(page.locator("main")).toContainText("Sigues a DotCSV.");
  await page.getByRole("button", { name: "Preparar mi primera lista" }).click(); await expect(rows(page).first()).toBeVisible({ timeout: 15_000 }); await expect.poll(() => page.evaluate(() => window.__yt?.log.length || 0)).toBeGreaterThan(0);
  await page.waitForTimeout(400); await page.goto("/#/gustos"); await expect(page.getByRole("textbox", { name: /preferencias|gustos/i })).toHaveValue("Me interesa: Novedades de IA"); await page.goto("/"); await expect(box(page)).toBeVisible();
});
test("«Ahora no» lleva a Inicio; quien ya tenía listas no ve la bienvenida", async ({ page }) => {
  await fresh(page); await page.goto("/"); await page.getByRole("button", { name: "Ahora no" }).click(); await expect(box(page)).toBeVisible(); await page.waitForTimeout(400); await page.reload(); await expect(box(page)).toBeVisible();
  await ask(page, "Novedades de IA"); await expect(rows(page).first()).toBeVisible({ timeout: 15_000 }); await page.waitForTimeout(2000); await fresh(page); await page.evaluate(() => indexedDB.databases().then(all => all.forEach(d => indexedDB.deleteDatabase(d.name)))); await page.goto("/#/ajustes"); await page.goto("/"); await page.reload(); await expect(box(page)).toBeVisible(); await expect(page.getByRole("heading", { name: "Tu emisora, en dos minutos" })).toHaveCount(0);
});
test("otro dispositivo entra con el enlace del QR, una sola vez", async ({ page, browser, baseURL }) => {
  await page.goto("/#/ajustes"); await page.getByRole("button", { name: /^Usar en otro dispositivo/ }).click(); const sheet = page.getByRole("dialog"); await expect(sheet.getByRole("img", { name: "Código QR para entrar" })).toBeVisible(); expect(await tiny(page)).toEqual([]);
  const link = await sheet.getByRole("button", { name: "Copiar el enlace" }).getAttribute("data-link"); expect(link).toMatch(/#\/entrar\/[0-9a-f]{32}$/); const size = await sheet.locator(".qr").boundingBox(); expect(size.width).toBeGreaterThan(180);
  const enter = async () => { const c = await browser.newContext({ baseURL }), p = await c.newPage(); await p.goto(link); return [c, p] };
  const [one, first] = await enter(); await expect(first.getByRole("textbox", { name: "Tu petición" })).toBeVisible(); expect(new URL(first.url()).hash).toBe("#/"); await one.close();
  const [two, second] = await enter(); await expect(second.getByRole("alert")).toContainText("ya se ha usado o ha caducado"); await second.getByLabel("Código de acceso").fill(CODE); await second.getByRole("button", { name: "Entrar" }).click(); await expect(second.getByRole("textbox", { name: "Tu petición" })).toBeVisible(); await two.close();
});
test("el precio está junto a lo que gasta, y pasa a ser el de verdad", async ({ page }) => {
  await page.goto("/"); const main = page.locator("main"); await expect(main).toContainText("Cuesta unos 3 céntimos. Hoy llevas 0,21 $"); await page.getByRole("button", { name: "Programa" }).click(); await expect(main).toContainText("Cuesta unos 40 céntimos y tarda unos minutos");
  await ask(page, "Novedades de IA"); await expect(rows(page).first()).toBeVisible({ timeout: 15_000 }); await expect(main).toContainText("Cada resumen nuevo cuesta unos 3 céntimos. El vídeo, nada."); await expect(page.locator("main .btn.sun")).toBeEnabled();
  await page.locator("nav.tabs").getByRole("link", { name: "Inicio" }).click(); await expect(main).toContainText(/Cuesta unos [23] céntimos/); await expect.poll(async () => (await (await page.context().request.get("/api/sync?since=0")).json()).docs.find(d => d.kind === "cost" && !d.gone)?.data.list?.[0]).toBe(1); /* apuntado lo que costó de verdad: dos o tres llamadas de 1 céntimo */ await page.goto("/#/ajustes"); await expect(main).toContainText("Gasto de hoy"); await expect(main).toContainText("0,21 $");
});
