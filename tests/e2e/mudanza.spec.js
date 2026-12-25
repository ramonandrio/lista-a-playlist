// La página de relevo (mudanza/index.html), de principio a fin: lee los gustos antiguos y la web nueva entiende su enlace.
import { readFileSync } from "node:fs";
import { expect, test, tiny } from "./helpers.js";

const OLD_SITE = "https://antigua.test/";
const PLACEHOLDER = 'const NEW_SITE = "https://sintonia.ramon-andrio.workers.dev";';
const source = readFileSync("mudanza/index.html", "utf8");

// Sirve la página como si fuera la web antigua, con la dirección de la web de pruebas en la constante.
async function openOld(page, newSite, taste){
  expect(source).toContain(PLACEHOLDER);
  const body = source.replace(PLACEHOLDER, `const NEW_SITE = "${newSite}";`);
  await page.route(OLD_SITE, r => r.fulfill({ contentType: "text/html", body }));
  if (taste !== undefined) await page.addInitScript(text => { if (location.hostname === "antigua.test") localStorage.setItem("pl:taste", text) }, typeof taste === "string" ? taste : JSON.stringify(taste));
  await page.goto(OLD_SITE);
}

// La forma real de la web antigua: del más antiguo al más nuevo, con títulos sin cortar.
const old = n => ({ id: String(n).padStart(11, "0"), t: `Vídeo número ${n} ` + "ñ".repeat(100) + "🎵".repeat(20), c: "Canal de música", short: n % 2 === 0, v: n % 2 ? 2 : -1 });

test.use({ welcomed: false }); // parten de alguien sin preferencias guardadas

test("lleva los 200 últimos gustos y la web nueva los entiende (1.14)", async ({ page, baseURL }) => {
  await openOld(page, baseURL, { note: "Nada de bebés con IA", langs: ["es", "it"], items: Array.from({ length: 205 }, (_, n) => old(n)) });
  expect(await tiny(page)).toEqual([]);
  await expect(page.getByRole("link", { name: "Volver a la web anterior" })).toHaveAttribute("href", "../");
  await expect(page.getByRole("link", { name: "Abrir sin llevar nada" })).toHaveAttribute("href", baseURL + "/");
  const move = page.getByRole("link", { name: "Abrir y llevar mis gustos" });
  const url = new URL(await move.getAttribute("href"));
  expect([url.pathname, url.search]).toEqual(["/", ""]); // los datos, solo detrás de #
  await move.click();
  await expect(page.getByText("Voy a añadir 200 valoraciones y tus preferencias.")).toBeVisible();
  await page.getByRole("button", { name: "Añadir", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Tus preferencias" })).toHaveValue("Nada de bebés con IA");
  await expect(page.getByRole("checkbox", { name: "Italiano" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Inglés" })).not.toBeChecked();
  await expect(page.locator(".set li .grow").first()).toContainText("Vídeo número 203 "); // el último voto, arriba
  const stored = async () => (await (await page.context().request.get("/api/sync?since=0")).json()).docs.filter(d => d.kind === "taste" && !d.gone);
  await expect.poll(async () => (await stored()).length).toBe(200);
  const first = (await stored()).find(d => d.id === old(5).id);
  expect([...first.data.t]).toHaveLength(120);
});

for (const [name, taste] of [["sin nada guardado", undefined], ["con los gustos borrados", { note: "", items: [], langs: ["es", "en"] }], ["con los datos estropeados", "{mal"]])
  test(`${name}, el botón abre la web nueva sin más (1.14)`, async ({ page, baseURL }) => {
    await openOld(page, baseURL, taste);
    await expect(page.getByRole("link", { name: "Abrir sin llevar nada" })).toBeHidden();
    const move = page.getByRole("link", { name: "Abrir la web nueva" });
    await expect(move).toHaveAttribute("href", baseURL + "/");
    expect(await tiny(page)).toEqual([]);
    await move.click();
    await expect(page).toHaveURL(baseURL + "/");
  });
