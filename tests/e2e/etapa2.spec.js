// Qué significa «hecho» en la etapa 2.
import { ask, expect, test, tiny } from "./helpers.js";
const rows = page => page.locator("main .rows > li");
test("(2.1) añadir un canal y ver sus novedades sin gastar búsquedas", async ({ page }) => {
  await page.goto("/#/fuentes"); const left = async () => (await (await page.request.get("/api/usage")).json()).searches.left, before = await left(); await page.getByRole("textbox", { name: "Añadir un canal" }).fill("@dotcsv"); await page.getByRole("button", { name: "Añadir", exact: true }).click(); await expect(rows(page).filter({ hasText: "DotCSV" })).toBeVisible(); expect(await tiny(page)).toEqual([]);
  await page.getByRole("button", { name: "Ver novedades" }).click(); await expect(rows(page)).toHaveCount(3); expect(await left()).toBe(before);
  await page.goto("/#/fuentes"); await page.getByRole("textbox", { name: "Añadir un canal" }).fill("@nadie"); await page.getByRole("button", { name: "Añadir", exact: true }).click(); await expect(page.getByRole("status").filter({ hasText: "No encuentro ese canal" })).toBeVisible();
});
test("(2.4) programa: se prepara en el servidor aunque se cierre la web, y enseña qué está contrastado", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: "Programa", exact: true }).click(); await page.getByRole("slider", { name: "Duración" }).fill("0"); await page.getByRole("textbox", { name: "Tu petición" }).fill("Novedades de IA"); await page.getByRole("button", { name: /^Preparar/ }).click(); await expect(page.getByRole("status").filter({ hasText: /Viendo|Decidiendo|Contrastando|Escribiendo|Grabando|Eligiendo|Empezando/ })).toBeVisible({ timeout: 10_000 });
  await page.goto("about:blank"); await page.waitForTimeout(4000); await page.goto("/#/biblioteca"); await rows(page).filter({ hasText: "Lo último en IA" }).locator(".open").click();
  await expect(page.locator(".chapter")).toHaveCount(2); await expect(page.locator(".chapter").nth(0)).toContainText("Contrastado"); await expect(page.locator(".chapter").nth(0).getByRole("link", { name: "Web oficial" })).toHaveAttribute("href", "https://example.com/precio"); await expect(page.locator(".chapter").nth(1)).toContainText("Sin confirmar"); expect(await tiny(page)).toEqual([]);
  await page.getByRole("button", { name: "Reproducir" }).click(); await expect.poll(() => page.evaluate(() => document.querySelector("audio").currentSrc)).toContain("/api/programs/"); await page.getByRole("button", { name: "Capítulo siguiente" }).click(); await expect(page.locator(".chapter").nth(1)).toHaveClass(/now/); await page.locator(".chapter").nth(0).getByRole("button").first().click(); await expect(page.locator(".chapter").nth(0)).toHaveClass(/now/); await expect(page.getByRole("slider", { name: "Avance" })).toBeVisible();
});
test("(2.4) programa que falla: dice por qué y deja reintentar", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: "Programa", exact: true }).click(); await page.getByRole("textbox", { name: "Tu petición" }).fill("sin saldo"); await page.getByRole("button", { name: /^Preparar/ }).click(); const why = page.getByRole("status").filter({ hasText: /saldo/i }); await expect(why).toBeVisible({ timeout: 15_000 }); await expect(why).not.toContainText("Error"); await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
});
test("(2.1) seguir un canal desde un vídeo, y que se note en la lista", async ({ page }) => {
  await ask(page, "Novedades de IA"); const mine = rows(page).filter({ hasText: "DotCSV" }).first(); await expect(mine).toBeVisible({ timeout: 15_000 }); await mine.getByRole("button", { name: /^Opciones/ }).click(); await page.getByRole("dialog").getByRole("button", { name: /^Seguir este canal/ }).click(); await expect(mine).toContainText("Lo sigues"); await page.getByRole("button", { name: "Deshacer" }).click(); await expect(mine).not.toContainText("Lo sigues");
});
test("(2.1) en el resumen ampliado se ve el canal y se sigue sin salir de allí", async ({ page }) => {
  await ask(page, "Novedades de IA"); await expect(rows(page).first()).toBeVisible({ timeout: 15_000 }); await page.getByRole("button", { name: "Resumen en español" }).click(); await page.locator(".mini").getByRole("button", { name: /^Ampliar/ }).click(); const main = page.locator("main"); await expect(main.locator(".author")).toContainText("DotCSV, hoy");
  await main.getByRole("button", { name: "Seguir a DotCSV" }).click(); await expect(main.getByRole("button", { name: "Dejar de seguir a DotCSV" })).toHaveText("Siguiendo"); expect(await tiny(page)).toEqual([]); await page.waitForTimeout(400);
  await main.getByRole("button", { name: "Dejar de seguir a DotCSV" }).click(); await expect(main.getByRole("button", { name: "Seguir a DotCSV" })).toBeVisible(); await page.getByRole("button", { name: "Deshacer" }).click(); await expect(main.getByRole("button", { name: "Dejar de seguir a DotCSV" })).toBeVisible();
});
