import { expect, test } from "./helpers.js";
test("diagnóstico: todos los servicios responden", async ({ page }) => {
  test.setTimeout(60_000); await page.goto("/diagnostico"); const items = page.locator("#tests li");
  for (let i = 0; i < await items.count(); i++){ await items.nth(i).getByRole("button").click(); await expect(items.nth(i).getByRole("status")).toContainText("Funciona", { timeout: 20_000 }) }
});
