// Traer los gustos de la web antigua (1.14): la pantalla #/importar/<datos>.
import { CODE, expect, test, tiny } from "./helpers.js";

const id = letter => letter.repeat(11);
const vote = (letter, v, title = "Vídeo " + letter) => ({ id: id(letter), t: title, c: "Canal " + letter, short: true, v });
const link = data => "/#/importar/" + encodeURIComponent(JSON.stringify(data));
const DATA = { note: "Nada de bebés", langs: ["en", "fr"], items: [vote("a", 2), vote("b", -2), vote("c", 2)] };

// Deja en el servidor lo que ya tenía la persona en otro dispositivo.
const seed = async (page, docs) => expect((await page.context().request.post("/api/sync", { data: { docs: docs.map(([kind, docId, data]) => ({ kind, id: docId, at: Date.now(), gone: false, data })) } })).ok()).toBeTruthy();
const saved = async page => {
  const { docs } = await (await page.context().request.get("/api/sync?since=0")).json();
  return Object.fromEntries(docs.filter(d => !d.gone).map(d => [d.kind + "/" + d.id, d.data]));
};
const add = page => page.getByRole("button", { name: "Añadir", exact: true });
const tastesTitle = page => page.getByRole("heading", { name: "Tus gustos" });

test.use({ welcomed: false }); // parten de alguien sin preferencias guardadas

test("añade los que faltan sin pisar lo que había, junta las preferencias y limpia la dirección (1.14)", async ({ page }) => {
  await seed(page, [["taste", id("a"), { t: "El de antes", c: "Otro", short: true, v: -2 }], ["pref", "general", { note: "Más ciencia", langs: ["es"], minutes: 30 }]]);
  await page.goto(link(DATA));
  await expect(page.getByText("Voy a añadir 2 valoraciones y tus preferencias.")).toBeVisible(); // la que ya estaba no cuenta
  expect(await tiny(page)).toEqual([]);
  await add(page).click();
  await expect(tastesTitle(page)).toBeVisible();
  await expect(page.getByText("Añadido: 2 valoraciones")).toBeVisible();
  expect(page.url()).not.toContain("importar");
  await expect(page.getByRole("textbox", { name: "Tus preferencias" })).toHaveValue("Más ciencia\nNada de bebés");
  await expect.poll(async () => Object.keys(await saved(page)).length).toBe(4);
  await expect.poll(async () => (await saved(page))["pref/general"].langs).toEqual(["es", "en", "fr"]);
  const docs = await saved(page);
  expect(docs["taste/" + id("a")]).toEqual({ t: "El de antes", c: "Otro", short: true, v: -2 });
  expect(docs["taste/" + id("b")]).toEqual({ t: "Vídeo b", c: "Canal b", short: true, v: -2 });
  expect(docs["pref/general"].minutes).toBe(30);
  await page.goBack(); // los datos no quedan en el historial
  expect(page.url()).not.toContain("importar");
});

test("sin preferencias guardadas se queda con las del enlace, y los más nuevos salen primero (1.14)", async ({ page }) => {
  await page.goto(link({ ...DATA, langs: ["fr"] }));
  await add(page).click();
  await expect(tastesTitle(page)).toBeVisible();
  await expect(page.locator(".set li .grow")).toContainText(["Vídeo c", "Vídeo b", "Vídeo a"]);
  await expect.poll(async () => (await saved(page))["pref/general"]?.langs).toEqual(["fr"]);
});

test("lo que viene en el enlace se valida y se enseña como texto (1.14)", async ({ page }) => {
  const items = [vote("a", 2, "<img src=x onerror=alert(1)>" + "y".repeat(300)), vote("b", 3), vote("c", 1.5), vote("d", "2"), { ...vote("e", 2), id: "corto" }, null, { ...vote("f", -2), t: 7, c: {}, extra: "no" }];
  await page.goto(link({ note: 5, langs: "es", items }));
  await expect(page.getByText("Voy a añadir 2 valoraciones.")).toBeVisible();
  await add(page).click();
  await expect(page.getByText("<img src=x")).toBeVisible();
  await expect.poll(async () => Object.keys(await saved(page)).sort()).toEqual(["taste/" + id("a"), "taste/" + id("f")]);
  const docs = await saved(page);
  expect(docs["taste/" + id("a")].t).toHaveLength(120);
  expect(docs["taste/" + id("f")]).toEqual({ t: "", c: "", short: true, v: -2 });
});

for (const [name, address, message] of [
  ["roto", "/#/importar/%7Bno-es-json", "Este enlace está roto"],
  ["mal codificado", "/#/importar/%E0%A4%A", "Este enlace está roto"],
  ["que no es un objeto", link(null), "Este enlace está roto"],
  ["vacío", link({ note: "  ", langs: [], items: [] }), "Este enlace no trae ningún gusto"],
]) test(`un enlace ${name} se explica y no rompe nada (1.14)`, async ({ page }) => {
  await page.goto(address);
  await expect(page.getByText(message)).toBeVisible();
  await expect(page.getByText("Vuelve a la web antigua")).toBeVisible();
  expect(page.url()).not.toContain("importar");
  expect(await tiny(page)).toEqual([]);
  await page.getByRole("button", { name: "Ir al inicio" }).click();
  await expect(page.getByText(message)).toBeHidden();
  expect(await saved(page)).toEqual({});
});

test("se puede decir que no (1.14)", async ({ page }) => {
  await page.goto(link(DATA));
  await page.getByRole("button", { name: "No añadir nada" }).click();
  await expect(page.getByRole("button", { name: "No añadir nada" })).toBeHidden();
  expect(page.url()).not.toContain("importar");
  expect(await saved(page)).toEqual({});
});

test("sin conexión lo dice, no pierde el enlace y se puede reintentar (1.14)", async ({ page }) => {
  await page.route("**/api/sync**", r => r.abort());
  await page.goto(link(DATA));
  await add(page).click();
  await expect(page.getByRole("alert")).toContainText("No se ha podido conectar");
  expect(page.url()).toContain("importar");
  await page.unroute("**/api/sync**");
  await add(page).click();
  await expect(tastesTitle(page)).toBeVisible();
});

test("sin haber entrado, pide el código y luego sigue por donde iba (1.14)", async ({ page, context }) => {
  await seed(page, [["pref", "general", { note: "Más ciencia", langs: ["es"] }]]);
  await context.clearCookies();
  await context.addInitScript(() => localStorage.removeItem("dentro"));
  await page.goto(link(DATA));
  await expect(add(page)).toBeHidden();
  await page.getByLabel("Código de acceso").fill(CODE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await add(page).click();
  await expect(page.getByRole("textbox", { name: "Tus preferencias" })).toHaveValue("Más ciencia\nNada de bebés"); // lo del servidor no se pisa
});
