// Qué significa «hecho» en la etapa 3.
import { expect, test, tiny } from "./helpers.js";
test("(3.1) programar el informativo y recordarlo", async ({ page }) => {
  await page.goto("/#/informativo"); await page.getByRole("textbox", { name: "De qué va" }).fill("Novedades de IA"); await page.getByLabel("Hora", { exact: true }).fill("07:30"); await page.getByRole("checkbox", { name: "Sábado" }).uncheck(); await page.getByRole("switch", { name: "Informativo de la mañana" }).check(); await expect(page.locator("main")).toContainText(/El próximo/); expect(await tiny(page)).toEqual([]);
  await page.waitForTimeout(400); await page.reload(); await expect(page.getByRole("textbox", { name: "De qué va" })).toHaveValue("Novedades de IA"); await expect(page.getByLabel("Hora", { exact: true })).toHaveValue("07:30"); await expect(page.getByRole("checkbox", { name: "Sábado" })).not.toBeChecked();
});
test("(3.2) probarlo ahora y encontrarlo en el canal de podcast", async ({ page }) => {
  await page.goto("/#/informativo"); await page.getByRole("textbox", { name: "De qué va" }).fill("Novedades de IA"); await page.getByRole("switch", { name: "Informativo de la mañana" }).check(); await page.waitForTimeout(2500); await page.getByRole("button", { name: "Preparar uno ahora" }).click(); await expect(page.locator("main")).toContainText(/Informativo del/, { timeout: 15_000 });
  const href = await page.getByRole("link", { name: "Abrir en Podcasts" }).getAttribute("href"); expect(href).toMatch(/^podcast:\/\/localhost:\d+\/podcast\/[0-9a-f]{40}\.xml$/); await expect.poll(async () => (await (await page.request.get(href.replace("podcast://", "http://"))).text()).includes("<item>"), { timeout: 15_000 }).toBe(true);
});
