// Habituales: guardar las búsquedas de una lista, repetirla con un toque y afinarla.
import { ask, expect, test, tiny } from "./helpers.js";
const rows = page => page.locator("main .rows > li"), repeat = page => page.getByRole("button", { name: "Repetir: Novedades de IA" }), titles = page => page.evaluate(async () => { const { docs } = await import("/js/session.js"); return docs.list("list").map(l => l.data.items.map(i => i.key)) });
const home = page => page.locator("nav.tabs").getByRole("link", { name: "Inicio" }).click();
const list = async page => { await page.goto("/"); await page.getByRole("slider").fill("0"); await page.getByRole("textbox", { name: "Tu petición" }).fill("Novedades de IA"); await page.getByRole("button", { name: /^Preparar/ }).click(); await expect(rows(page).first()).toBeVisible({ timeout: 15_000 }) };
const save = async page => { await list(page); await page.getByRole("button", { name: "Guardar en Habituales" }).click(); await expect(page.getByRole("button", { name: "Quitar de Habituales" })).toBeVisible() };

test("se guarda al final de la lista y se repite con un toque: sin pensarla otra vez y sin repetir vídeos", async ({ page }) => {
  await save(page); const calls = []; page.on("request", r => r.url().endsWith("/api/ai/chat") && calls.push(JSON.parse(r.postData())));
  await home(page); await expect(page.getByRole("heading", { name: "Habituales" })).toBeVisible(); await expect(page.getByRole("heading", { name: "Pedir otra vez" })).toHaveCount(0); expect(await tiny(page)).toEqual([]);
  await repeat(page).click(); await expect(page.getByRole("heading", { level: 1 })).toHaveText("Novedades de IA", { timeout: 15_000 }); await expect(rows(page).first()).toBeVisible(); await expect(page.locator(".player iframe")).toBeVisible();
  expect(calls.map(c => [c.response_format.json_schema.name, c.model])).toEqual([["pick", "anthropic/claude-haiku-5.5"]]); const [now, before] = await titles(page); expect(now.length).toBeGreaterThan(3); expect(now.filter(k => before.includes(k))).toEqual([]);
  await home(page); await expect(page.locator("main")).toContainText("Última vez, hoy");
});
test("cuando no queda nada nuevo lo dice, sin crear una lista vacía", async ({ page }) => {
  await save(page); await page.evaluate(async () => { const { docs } = await import("/js/session.js"), [{ id, data }] = docs.list("list"); docs.put("list", id, { ...data, items: [...data.items, ...Array.from({ length: 60 }, (_, n) => ({ key: ("s" + n).padEnd(11, "x"), q: "", options: data.items[0].options, sel: 0, on: false }))] }) });
  await home(page); await repeat(page).click(); await expect(page.locator("main").getByRole("status").filter({ hasText: "Hoy no hay nada nuevo de esto" })).toBeVisible({ timeout: 15_000 }); expect(await titles(page)).toHaveLength(1);
});
test("las búsquedas se cambian a mano, y se puede deshacer", async ({ page }) => {
  await save(page); await home(page); const more = () => page.getByRole("button", { name: "Opciones: Novedades de IA" }).click(), dialog = page.getByRole("dialog"); await more(); await dialog.getByRole("button", { name: /^Cambiar las búsquedas/ }).click(); await dialog.getByRole("textbox").fill("agentes de IA\n#robots"); expect(await tiny(page)).toEqual([]); await dialog.getByRole("button", { name: "Guardar" }).click();
  await more(); await expect(dialog).toContainText("«agentes de IA», «robots»"); await dialog.getByRole("button", { name: "Cerrar" }).click(); await page.getByRole("button", { name: "Deshacer" }).click(); await more(); await expect(dialog).toContainText("«novedades IA», «AI news»");
});
test("afinar enseña qué cambia y por qué, y no toca nada hasta aceptarlo", async ({ page }) => {
  await save(page); await home(page); const more = () => page.getByRole("button", { name: "Opciones: Novedades de IA" }).click(), dialog = page.getByRole("dialog"); let sent = ""; page.on("request", r => { if (r.url().endsWith("/api/ai/chat")) sent = r.postData() });
  await more(); await dialog.getByRole("button", { name: /^Afinar/ }).click(); await expect(dialog).toContainText("saltas casi todo"); await expect(dialog).toContainText("Nuevas: «novedades IA hoy», «AI news»"); expect(sent).toContain("still in the lists"); expect(await tiny(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Cerrar" }).click(); await more(); await expect(dialog).toContainText("«novedades IA», «AI news»"); await dialog.getByRole("button", { name: /^Afinar/ }).click(); await dialog.getByRole("button", { name: "Usar las nuevas" }).click(); await more(); await expect(dialog).toContainText("«novedades IA hoy», «AI news»");
});
test("se quita y se recupera; las listas de canciones no se ofrecen", async ({ page }) => {
  await save(page); await home(page); await page.getByRole("button", { name: "Opciones: Novedades de IA" }).click(); await page.getByRole("dialog").getByRole("button", { name: "Quitar de Habituales" }).click(); await expect(repeat(page)).toHaveCount(0); await expect(page.getByRole("heading", { name: "Pedir otra vez" })).toBeVisible(); await page.getByRole("button", { name: "Deshacer" }).click(); await expect(repeat(page)).toBeVisible();
  await ask(page, "canciones tranquilas"); await expect(rows(page).first()).toBeVisible({ timeout: 15_000 }); await page.getByRole("button", { name: "Más opciones" }).click(); await expect(page.getByRole("dialog").getByRole("button", { name: "Compartir con un enlace" })).toBeVisible(); await expect(page.getByRole("button", { name: /Habituales/ })).toHaveCount(0);
});
