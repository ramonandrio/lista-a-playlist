// Avisos del informativo (3.3) y lo que conecta programas, fuentes e informativo con Inicio, Biblioteca y Ajustes.
import { expect, test, tiny, box } from "./helpers.js";

const HOUR = 36e5;
const save = async (page, ...docs) => expect((await page.request.post("/api/sync", { data: { docs: docs.map(d => ({ at: Date.now(), ...d })) } })).ok()).toBeTruthy();
const schedule = (data = {}) => ({ kind: "schedule", id: "manana", data: { on: true, days: [1, 2, 3, 4, 5], at: "07:30", minutes: 8, request: "Novedades de IA", format: "solo", ...data } });
const program = (id, data = {}) => ({ kind: "program", id, data: {
  show: "manana", title: "Informativo del jueves", request: "Novedades de IA", minutes: 8, format: "solo", videos: [], state: "ready",
  seconds: 480, chapters: [{ title: "Uno", start: 0, seconds: 480, videos: [], checks: [], script: [] }], createdAt: Date.now(), ...data } });
const source = (id, on = true) => ({ kind: "source", id, data: { name: "Canal " + id, handle: "@" + id, thumb: "", uploads: "UU" + id, on } });
const main = page => page.locator("main");
const prepare = page => page.getByRole("button", { name: /^Preparar/ });
const rows = page => page.locator("main .rows > li");
const onFirstScreen = async page => { await page.evaluate(() => document.activeElement?.blur()); /* mientras se escribe, el menú se esconde */ const b = await box(prepare(page)), nav = await box(page.locator("nav.tabs")); expect(b.y + b.height).toBeLessThanOrEqual(nav.y) };

test("(3.3) el informativo de hoy sale arriba con su círculo y no echa «Preparar» de la pantalla", async ({ page }) => {
  await save(page, schedule(), program("manana-hoy"));
  await page.goto("/");
  await expect(main(page)).toContainText("Informativo del jueves");
  await expect(main(page)).toContainText("8 min");
  const notice = await box(page.getByRole("button", { name: "Escuchar" })), question = await box(page.getByRole("heading", { level: 1 }));
  expect(notice.y).toBeLessThan(question.y);
  await expect(page.getByRole("heading", { name: "Seguir escuchando" })).toHaveCount(0);
  await onFirstScreen(page);
  await page.getByRole("button", { name: "Programa", exact: true }).click();
  await onFirstScreen(page);
  expect(await tiny(page)).toEqual([]);
});

test("(3.3) uno preparado de verdad se escucha desde Inicio", async ({ page }) => {
  await save(page, schedule());
  expect((await page.request.post("/api/morning")).ok()).toBeTruthy();
  await page.goto("/");
  await page.getByRole("button", { name: "Escuchar" }).click({ timeout: 15_000 });
  await expect(page).toHaveURL(/#\/programa\//);
  await expect.poll(() => page.evaluate(() => document.querySelector("audio").currentSrc)).toContain("/api/programs/");
});

test("(3.3) mientras se prepara dice en qué va", async ({ page }) => {
  await save(page, schedule(), program("manana-hoy", { state: "working", stage: "Viendo 8 vídeos" }));
  await page.goto("/");
  await expect(page.getByRole("status").filter({ hasText: "Viendo 8 vídeos" })).toBeVisible();
  await onFirstScreen(page);
});

test("(3.3) si ha fallado dice por qué, y «Reintentar» pide otro", async ({ page }) => {
  await save(page, schedule(), program("manana-hoy", { state: "failed", error: "No queda saldo en OpenRouter." }));
  await page.goto("/");
  await expect(page.getByRole("status").filter({ hasText: "No queda saldo" })).toBeVisible();
  await onFirstScreen(page);
  expect(await tiny(page)).toEqual([]);
  const asked = page.waitForRequest(r => r.url().endsWith("/api/morning") && r.method() === "POST");
  await page.getByRole("button", { name: "Reintentar" }).click();
  await asked;
  await expect(main(page)).not.toContainText("No queda saldo");
});

test("(3.3) el problema del límite sale tal cual", async ({ page }) => {
  const problem = "Hoy no hay informativo: este mes llevas 15.20 $ y el límite es 15 $.";
  await save(page, schedule({ problem }));
  await page.goto("/");
  await expect(page.getByRole("status").filter({ hasText: problem })).toBeVisible();
  await onFirstScreen(page);
});

test("(3.3) sin nada que avisar no sale nada: apagado, de ayer o ya escuchado", async ({ page }) => {
  const quiet = async (...docs) => {
    await save(page, ...docs);
    await page.goto("about:blank"); await page.goto("/");
    await expect(prepare(page)).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByRole("button", { name: "Escuchar" })).toHaveCount(0);
    await expect(main(page)).not.toContainText("Hoy no hay informativo");
  };
  await quiet(schedule({ on: false, problem: "Hoy no hay informativo: límite." }), program("manana-hoy"));
  await quiet(schedule(), program("manana-hoy", { createdAt: Date.now() - 36 * HOUR }));
  await quiet(program("manana-hoy"), { kind: "play", id: "manana-hoy", data: { type: "program", mode: "audio", key: "manana-hoy", t: 480, done: true } });
});

test("(2.4) pedir un programa: 30 minutos como mucho, con sus voces, y todo se recuerda", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("group", { name: "Voces" })).toHaveCount(0);
  await page.getByRole("button", { name: "Programa", exact: true }).click();
  await page.getByRole("slider", { name: "Duración" }).fill("9");
  await expect(prepare(page)).toHaveText("Preparar programa de 30 min");
  await expect(main(page)).toContainText("Cuesta unos 40 céntimos y tarda unos minutos");
  await page.getByRole("button", { name: "Dos voces" }).click();
  await page.getByRole("textbox", { name: "Tu petición" }).fill("Novedades de IA");
  await onFirstScreen(page);
  expect(await tiny(page)).toEqual([]);
  await page.waitForTimeout(400); // el dial se guarda con retraso
  await page.getByRole("link", { name: "Ajustes" }).click();
  await page.getByRole("link", { name: "Inicio" }).click();
  await expect(page.getByRole("button", { name: "Programa", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Dos voces" })).toHaveAttribute("aria-pressed", "true");
  const asked = page.waitForRequest(r => r.url().endsWith("/api/programs") && r.method() === "POST");
  await prepare(page).click();
  expect((await asked).postDataJSON()).toEqual({ request: "Novedades de IA", minutes: 30, format: "duo" });
  await expect(page).toHaveURL(/#\/programa\//);
});

test("(2.3) si sigue algún canal, lo nuevo de sus canales va primero", async ({ page }) => {
  await save(page, source("uno", false));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Lo nuevo de mis canales" })).toHaveCount(0);
  await save(page, source("dos"));
  await page.goto("about:blank"); await page.goto("/");
  await expect(page.locator("main .again").first()).toHaveText("Lo nuevo de mis canales");
  await page.locator("main .again").first().click();
  await expect(page.getByRole("textbox", { name: "Tu petición" })).toHaveValue("Lo nuevo de mis canales");
  await save(page, { kind: "request", id: "antes", data: { text: "Cocina japonesa", minutes: 8, n: 1 } });
  await page.goto("about:blank"); await page.goto("/");
  await expect(page.getByRole("heading", { name: "Pedir otra vez" })).toBeVisible();
  await expect(page.locator("main .again")).toHaveText(["Lo nuevo de mis canales", "Cocina japonesa"]);
});

test("(2.4) Biblioteca: programas entre las listas, con su estado y un selector que se recuerda", async ({ page }) => {
  const list = { kind: "list", id: "l1", data: { name: "Novedades de IA", type: "shorts", created: Date.now() - HOUR, items: [] } };
  await save(page, list);
  await page.goto("/#/biblioteca");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole("group", { name: "Qué ver" })).toHaveCount(0);
  await save(page,
    program("p1", { title: "Informativo del jueves", seconds: 720 }),
    program("p2", { show: undefined, title: "", request: "La fusión nuclear", state: "working", createdAt: Date.now() - 2 * HOUR }),
    program("p3", { show: undefined, title: "Baterías", state: "failed", createdAt: Date.now() - 3 * HOUR }),
    { kind: "play", id: "p1", data: { type: "program", mode: "audio", key: "p1", t: 180, done: false } });
  await page.goto("about:blank"); await page.goto("/#/biblioteca");
  await expect(rows(page).locator(".name")).toHaveText(["Informativo del jueves", "Novedades de IA", "La fusión nuclear", "Baterías"]);
  await expect(rows(page).nth(0)).toContainText("Programa, 12 min, quedan 9");
  await expect(rows(page).nth(2)).toContainText("Programa, se está preparando");
  await expect(rows(page).nth(3)).toContainText("Programa, no se ha podido preparar");
  expect(await tiny(page)).toEqual([]);
  await page.getByRole("button", { name: "Programas" }).click();
  await expect(rows(page)).toHaveCount(3);
  await page.getByRole("link", { name: "Ajustes" }).click();
  await page.getByRole("link", { name: "Biblioteca" }).click();
  await expect(rows(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Listas" }).click();
  await expect(rows(page)).toHaveCount(1);
});

test("(3.1) Ajustes: fuentes e informativo, con sus filas", async ({ page }) => {
  await page.goto("/#/ajustes");
  await expect(page.getByRole("button", { name: /^Fuentes/ })).toContainText("No sigues ningún canal");
  await expect(page.getByRole("button", { name: /^Informativo/ })).toContainText("Apagado");
  const row = async (days, text) => {
    await save(page, schedule({ days }));
    await page.goto("about:blank"); await page.goto("/#/ajustes");
    await expect(page.getByRole("button", { name: /^Informativo/ })).toContainText(text);
  };
  await save(page, source("uno"), source("dos", false));
  await row([1, 2, 3, 4, 5], "De lunes a viernes, a las 7:30");
  await row([1, 2, 3, 4, 5, 6, 7], "Todos los días, a las 7:30");
  await row([2, 4], "Martes y jueves, a las 7:30");
  await row([], "Apagado");
  await expect(page.getByRole("button", { name: /^Fuentes/ })).toContainText("Sigues 2 canales");
  expect(await tiny(page)).toEqual([]);
  await page.getByRole("button", { name: /^Fuentes/ }).click();
  await expect(page).toHaveURL(/#\/fuentes/);
});

test("(3.3) Ajustes: pasado el 80 % del límite lo dice y explica los dos topes", async ({ page }) => {
  let month = 12;
  await page.route("**/api/usage", r => r.fulfill({ json: { searches: { used: 27, left: 73, resetAt: Date.now() }, spending: { today: 0, month, limit: 15, remaining: 15 - month } } }));
  await page.goto("/#/ajustes");
  await expect(main(page)).toContainText("12,00 $ de 15 $"); // justo el 80 %: todavía no
  await expect(main(page)).not.toContainText("dos topes");
  month = 12.75;
  await page.reload();
  await expect(main(page)).toContainText("Llevas 12,75 $ de 15 $ este mes");
  await expect(main(page)).toContainText("dos topes");
});
test("(2.4) «Preparar» se ve entero aunque haya aviso, «Programa» elegido y algo sonando", async ({ page }) => {
  await save(page, schedule(), program("hoy")); await page.goto("/"); await expect(main(page).getByRole("button", { name: "Escuchar" })).toBeVisible(); await page.getByRole("textbox", { name: "Tu petición" }).fill("Novedades de IA"); await prepare(page).click(); await expect(rows(page).first()).toBeVisible({ timeout: 15_000 }); await page.getByRole("button", { name: "Resumen en español" }).click(); await expect(page.locator(".mini")).toBeVisible();
  await page.locator("nav.tabs").getByRole("link", { name: "Inicio" }).click(); await page.getByRole("button", { name: "Programa", exact: true }).click(); const b = await box(prepare(page)), bar = await box(page.locator(".mini")); expect(b.y + b.height).toBeLessThanOrEqual(bar.y);
});
