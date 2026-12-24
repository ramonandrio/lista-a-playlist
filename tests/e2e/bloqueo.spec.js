// Bloquear el móvil con un vídeo de YouTube: se para (YouTube no deja otra cosa). Al volver tiene que seguir, y con música se explica cómo oírla con el móvil bloqueado.
import { ask, box, expect, test, tiny } from "./helpers.js";
const state = page => page.evaluate(() => window.__yt.player.state), toast = page => page.locator("#status");
const list = async (page, text) => { await ask(page, text); await expect(page.locator("main .rows > li").first()).toBeVisible({ timeout: 15_000 }); await expect.poll(() => page.evaluate(() => window.__yt?.player?.state)).toBe(1); await expect(page.locator("main .btn.sun")).toBeEnabled() };
const see = (page, visible) => page.evaluate(v => { Object.defineProperty(document, "hidden", { configurable: true, get: () => !v }); document.dispatchEvent(new Event("visibilitychange")) }, visible);
const pausedBySystem = page => page.evaluate(() => window.__yt.player.set(2));

test("música: al volver sigue sola y se explica una vez, con el enlace desde la canción que suena", async ({ page }) => {
  await list(page, "canciones tranquilas"); const third = page.locator("main .rows > li .open").nth(2), now = (await third.getAttribute("data-key")).replace("open-", ""); await third.click(); await expect.poll(() => page.evaluate(() => window.__yt.log.at(-1))).toBe(now); await expect.poll(() => state(page)).toBe(1);
  await see(page, false); await pausedBySystem(page); await see(page, true); await expect.poll(() => state(page)).toBe(1); await expect(toast(page)).toContainText(/YouTube se para al bloquear el móvil/);
  const link = toast(page).getByRole("link", { name: "Seguir allí" }); await expect(link).toHaveAttribute("href", new RegExp("^https://www\\.youtube\\.com/watch_videos\\?video_ids=" + now)); expect(await tiny(page)).toEqual([]); const [t, v] = [await box(toast(page)), await box(page.locator(".player .frame"))]; expect(t.y + t.height).toBeLessThanOrEqual(v.y);
  // Al irse a la app de YouTube, lo de aquí se para y no vuelve a sonar solo.
  await page.context().route("https://www.youtube.com/**", r => r.fulfill({ contentType: "text/html", body: "app" })); await link.click(); await expect.poll(() => state(page)).toBe(2); await see(page, false); await see(page, true); await page.waitForTimeout(900); expect(await state(page)).toBe(2);
  await page.locator(".player").getByRole("button", { name: "Reproducir" }).click(); await see(page, false); await pausedBySystem(page); await see(page, true); await expect.poll(() => state(page)).toBe(1); await expect(toast(page)).toBeHidden();
});
test("aunque YouTube avise tarde de la pausa, al volver sigue; si la paraste tú, no", async ({ page }) => {
  await list(page, "canciones tranquilas"); await see(page, false); await see(page, true); await page.waitForTimeout(200); await pausedBySystem(page); await expect.poll(() => state(page)).toBe(1);
  await page.locator(".player").getByRole("button", { name: "Pausar" }).click(); await see(page, false); await see(page, true); await page.waitForTimeout(900); expect(await state(page)).toBe(2);
});
test("la opción para oírla con el móvil bloqueado está en el menú de las listas de música, y solo ahí", async ({ page }) => {
  const menu = async () => { await page.getByRole("button", { name: "Más opciones" }).click(); return page.getByRole("dialog").getByRole("link", { name: /^Escuchar con el móvil bloqueado/ }) };
  await list(page, "canciones tranquilas"); const now = await page.evaluate(() => window.__yt.player.id); await expect(await menu()).toHaveAttribute("href", new RegExp("video_ids=" + now + ",")); await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
  await page.goto("/"); await list(page, "Novedades de IA"); await expect(await menu()).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click(); await see(page, false); await pausedBySystem(page); await see(page, true); await expect.poll(() => state(page)).toBe(1); await expect(toast(page)).toBeHidden();
});
