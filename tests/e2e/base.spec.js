// Comprueba que el banco de pruebas, el acceso y la navegación funcionan. Tiene que pasar desde la tarea 1.1.
import { CODE, expect, test } from "./helpers.js";
test("servidor, acceso y servicios de mentira", async ({ page }) => {
  await page.goto("/"); const r = await page.evaluate(async () => { const g = async p => (await fetch(p)).json(); return [await g("/api/usage"), (await g("/api/yt/search?part=snippet&type=video&q=ia%20%23shorts")).items.length] });
  expect(r[0].searches.left).toBeGreaterThan(80); expect(r[1]).toBe(10);
});
test("sin código no se entra", async ({ browser, baseURL }) => { const c = await browser.newContext(); expect((await c.request.get(baseURL + "/api/usage")).status()).toBe(401); await c.close() });
test("el reproductor de mentira se comporta como el de YouTube", async ({ page }) => {
  await page.goto("/"); const log = await page.evaluate(() => new Promise(ok => {
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; const d = document.body.appendChild(document.createElement("div")), out = [];
    window.onYouTubeIframeAPIReady = () => { const p = new YT.Player(d, { videoId: "s1", playerVars: { autoplay: 1 }, events: { onStateChange: e => { out.push(e.data); if (e.data === 1 && out.length < 4) window.__yt.end(); if (e.data === 0) p.loadVideoById("bad1") }, onError: e => { out.push("error " + e.data); ok(out) } } }) };
    document.head.append(s);
  }));
  expect(log).toEqual([-1, 1, 0, -1, "error 150"]);
});
test("entrar con el código y moverse por la web", async ({ browser, baseURL }) => {
  const c = await browser.newContext({ baseURL }), p = await c.newPage(); await p.goto("/#/biblioteca"); await expect(p.locator("nav.tabs")).toBeHidden(); await p.getByLabel("Código de acceso").fill("otro"); await p.getByRole("button", { name: "Entrar" }).click(); await expect(p.getByRole("alert")).toHaveText("Ese código no es correcto.");
  await p.getByLabel("Código de acceso").fill(CODE); await p.getByRole("button", { name: "Entrar" }).click(); await expect(p.getByLabel("Código de acceso")).toHaveCount(0); expect(new URL(p.url()).hash).toBe("#/biblioteca"); await expect(p.locator("main h1")).toBeVisible();
  await c.clearCookies(); await p.goto("/#/ajustes"); await p.evaluate(async () => { const { api } = await import("/js/api.js"); await api("/api/usage").catch(() => {}) }); await expect(p.getByLabel("Código de acceso")).toBeVisible(); await c.close(); // si el código deja de valer, se vuelve a pedir
});
test("salir de un dispositivo sube lo pendiente y no deja nada guardado", async ({ page }) => {
  await page.goto("/#/ajustes"); await expect(page.locator("main h1")).toBeVisible(); await page.evaluate(async () => { const s = await import("/js/session.js"); s.docs.put("list", "mia", { name: "Mía", items: [], created: 1 }); s.signOut() });
  await expect(page.getByLabel("Código de acceso")).toBeVisible(); expect((await page.request.get("/api/usage")).status()).toBe(401);
  expect(await page.evaluate(() => new Promise(ok => { const r = indexedDB.open("emisora", 1); r.onsuccess = () => { const q = r.result.transaction("docs").objectStore("docs").count(); q.onsuccess = () => ok(q.result) } }))).toBe(0);
  await page.getByLabel("Código de acceso").fill(CODE); await page.getByRole("button", { name: "Entrar" }).click(); await expect(page.locator("main h1")).toBeVisible(); await expect.poll(() => page.evaluate(async () => (await import("/js/session.js")).docs.get("list", "mia")?.name)).toBe("Mía");
});
