// Qué significa «hecho» en la etapa 1. El número entre paréntesis es la tarea que tiene que hacer pasar cada prueba.
// Al crear una lista empieza a sonar sola, en pequeño y con la lista a la vista. Por eso las pruebas cuentan lo que ha sonado desde ese momento.
import { ask, box, expect, finger, test, tiny } from "./helpers.js";
const rows = page => page.locator("main .rows > li"), playing = page => page.evaluate(() => window.__yt?.log ?? []);
const list = async (page, text = "Novedades de IA") => { await ask(page, text); await expect(rows(page).first()).toBeVisible({ timeout: 15_000 }); await expect(page.locator("main .btn.sun")).toBeEnabled() };
const heard = async (page, f) => { await expect.poll(async () => (await playing(page)).length).toBeGreaterThan(0); const n = (await playing(page)).length; await f(); await expect.poll(async () => (await playing(page)).length).toBe(n + 1) }; // f() hace que suene exactamente un vídeo más
const tab = (page, name) => page.locator("nav.tabs").getByRole("link", { name });

test("(1.3) piezas de pantalla: selector, hoja y fila", async ({ page }) => {
  await page.goto("/__banco"); await page.waitForFunction(() => window.listo);
  await page.evaluate(async () => {
    const p = await import("/js/ui/parts.js"), item = { key: "k", q: "x", sel: 0, on: true, options: [{ id: "s1xxxxxxxxx", title: "Un vídeo", channel: "Canal", date: new Date().toISOString(), sec: 68, thumb: "https://i.ytimg.com/vi/x/mqdefault.jpg", short: true }] }; window.got = {};
    document.body.replaceChildren(p.segment("Modo", [["video", "Vídeo"], ["audio", "Resumen en español"]], "video", v => { got.mode = v }), window.h("ul", { class: "rows" }, p.listRow(item, { onOpen: () => { got.open = true }, onMore: () => { got.options = true }, vote: 2, now: true })), window.h("dialog", { class: "sheet", id: "sheet" }));
    window.openSheet = () => p.sheet("Opciones", [{ text: "Buscar más", detail: "Gasta una búsqueda", onclick: () => { got.more = true } }, { text: "Eliminar", danger: true, onclick(){} }]);
  });
  const got = () => page.evaluate(() => got); await page.getByRole("button", { name: "Resumen en español" }).click(); expect((await got()).mode).toBe("audio"); await expect(page.getByRole("button", { name: "Resumen en español" })).toHaveAttribute("aria-pressed", "true");
  const row = page.locator(".rows > li"); await expect(row).toHaveClass(/now/); await expect(row).toContainText("Canal, hoy"); await expect(row).toContainText("1:08"); await expect(row).toContainText("Te gusta"); await row.getByRole("button", { name: "Opciones: Un vídeo" }).click(); await row.locator(".open").click(); expect(await got()).toMatchObject({ options: true, open: true });
  await page.evaluate(() => openSheet()); await expect(page.getByRole("dialog", { name: "Opciones" })).toBeVisible(); await page.getByRole("button", { name: /^Buscar más/ }).click(); expect((await got()).more).toBe(true); await expect(page.getByRole("dialog")).toBeHidden(); await page.evaluate(() => openSheet()); await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toBeHidden(); await page.evaluate(() => openSheet()); await page.getByRole("button", { name: "Cerrar" }).click(); await expect(page.getByRole("dialog")).toBeHidden();
});
test("(1.4) Inicio: se puede pedir sin desplazarse", async ({ page }) => {
  await page.goto("/"); const text = await box(page.getByRole("textbox", { name: "Tu petición" })), go = await box(page.getByRole("button", { name: /^Preparar/ })), tabs = await box(page.locator("nav.tabs"));
  expect(text.y).toBeLessThan(240); expect(go.y + go.height).toBeLessThan(tabs.y);
});
test("(1.4) Inicio: el dial cambia la duración y se recuerda", async ({ page }) => {
  await page.goto("/"); await expect(page.getByRole("button", { name: "Preparar 15 min" })).toBeVisible(); await finger(page, page.getByRole("slider", { name: "Duración" }), [[5 / 9, .5]]); await expect(page.getByRole("button", { name: "Preparar 30 min" })).toBeVisible();
  await page.waitForTimeout(400); await page.reload(); await expect(page.getByRole("button", { name: "Preparar 30 min" })).toBeVisible();
});
test("(1.5) crear una lista: dura lo pedido y aparta lo que no encaja", async ({ page }) => {
  await list(page); await expect(page.getByRole("heading", { level: 1 })).toHaveText("Novedades de IA"); await expect(page.locator("main .lead")).toContainText(/1[456] min/); await expect(page.locator("main")).toContainText("«novedades IA»");
  await expect(rows(page).filter({ hasText: "BEBÉ" })).toHaveCount(0); await page.getByRole("button", { name: /apartados?$/ }).click(); await expect(page.getByText("HOY SÍ SE ENOJÓ EL BEBÉ").first()).toBeVisible();
});
test("(1.5) Lista: un botón grande y poco más antes del primer vídeo", async ({ page }) => {
  await list(page); const first = await box(rows(page).first()); expect(first.y).toBeLessThan(340);
  const before = await page.locator("main button, main a, main select, main input").evaluateAll((els, y) => els.filter(e => e.offsetParent && e.getBoundingClientRect().bottom <= y).length, first.y); expect(before).toBeLessThanOrEqual(6);
});
test("(1.5) Lista: cada fila tiene miniatura y solo dos controles, fáciles de tocar", async ({ page }) => {
  await list(page); const row = rows(page).first(); await expect(row.locator(".thumb img")).toBeVisible(); const buttons = row.getByRole("button"); expect(await buttons.count()).toBe(2);
  for (const b of await buttons.all()){ const s = await box(b); expect(s.width).toBeGreaterThanOrEqual(44); expect(s.height).toBeGreaterThanOrEqual(44) }
});
test("(1.4) petición que no vale o sin saldo: se explica al lado del botón, se queda a la vista y no se pierde el texto", async ({ page }) => {
  await ask(page, "sin saldo para novedades"); await expect(page.locator("main").getByRole("status").filter({ hasText: /saldo/i })).toBeVisible(); await expect(page.getByRole("textbox", { name: "Tu petición" })).toHaveValue("sin saldo para novedades");
  await ask(page, "una receta de croquetas"); await expect(page.locator("main").getByRole("status").filter({ hasText: /listas de canciones o de shorts/ })).toBeVisible();
});
test("(1.4) la tecla «Ir» del teclado lanza la petición, y la caja crece con lo que se dicta", async ({ page }) => {
  await page.goto("/"); const text = page.getByRole("textbox", { name: "Tu petición" }), low = (await box(text)).height; await expect(text).toHaveAttribute("enterkeyhint", "go"); await text.fill("Novedades de inteligencia artificial de esta semana explicadas por expertos, sin anuncios de cursos y que hablen de Claude Code"); expect((await box(text)).height).toBeGreaterThan(low);
  await text.fill("Novedades de IA"); await text.press("Enter"); await expect(rows(page).first()).toBeVisible({ timeout: 15_000 }); await expect(page.locator("main")).toContainText("«novedades IA»");
});
test("(1.4) con un vídeo en pequeño, el aviso de un problema no queda tapado", async ({ page }) => {
  await list(page); await tab(page, "Inicio").click(); await page.getByRole("textbox", { name: "Tu petición" }).fill(""); await page.getByRole("textbox", { name: "Tu petición" }).press("Enter"); const bad = page.locator("main p.bad"); await expect(bad).toHaveText(/Escribe qué/); const [b, v] = [await box(bad), await box(page.locator(".player"))]; expect(b.y + b.height).toBeLessThanOrEqual(v.y);
});
test("(1.4) se puede parar mientras se prepara", async ({ page }) => {
  await ask(page, "algo lento"); await page.getByRole("button", { name: "Parar" }).click(); await expect(page.getByRole("button", { name: /^Preparar/ })).toBeEnabled(); await expect(page.getByRole("textbox", { name: "Tu petición" })).toHaveValue("algo lento");
});
test("(1.6) votar: se nota, se recuerda y «no me gusta» aparta el vídeo", async ({ page }) => {
  const option = async (n, name) => { await rows(page).nth(n).getByRole("button", { name: /^Opciones: / }).click(); await page.getByRole("dialog").getByRole("button", { name, exact: true }).click(); await expect(page.getByRole("dialog")).toBeHidden() };
  await list(page); const n = await rows(page).count(); await option(0, "Me gusta"); await expect(rows(page).nth(0)).toContainText("Te gusta"); await option(1, "No me gusta"); await expect(rows(page)).toHaveCount(n - 1); await page.getByRole("button", { name: "Deshacer" }).click(); await expect(rows(page)).toHaveCount(n); await option(1, "No me gusta"); await expect(rows(page)).toHaveCount(n - 1);
  await page.waitForTimeout(400); await page.reload(); await expect(rows(page)).toHaveCount(n - 1); await expect(rows(page).nth(0)).toContainText("Te gusta");
});
test("(1.7) vídeo: empieza solo en pequeño, tocar una fila lo amplía, nunca mide menos de 200 × 200 y encadena", async ({ page }) => {
  await list(page); await expect(page.locator(".player iframe")).toBeVisible(); const frame = page.locator(".player .frame"), check = async () => { const s = await box(frame); expect(s.width).toBeGreaterThanOrEqual(200); expect(s.height).toBeGreaterThanOrEqual(200); return s }; expect((await check()).width).toBeLessThan(260);
  await heard(page, () => rows(page).nth(1).locator(".open").click()); expect((await check()).height).toBeGreaterThan(330); await page.getByRole("button", { name: "Ver la lista" }).click(); expect((await check()).width).toBeLessThan(260);
  await heard(page, () => page.evaluate(() => window.__yt.end())); await expect(rows(page).nth(2)).toHaveClass(/now/); await page.locator(".player").getByRole("button", { name: "Cerrar" }).click(); await expect(page.locator(".player")).toBeHidden();
});
test("(1.7) un short que YouTube repite en bucle pasa al siguiente, y una sola vez", async ({ page }) => {
  await list(page); const first = (await playing(page)).length; await page.evaluate(() => window.__yt.loop()); await expect(rows(page).nth(1)).toHaveClass(/now/); await page.waitForTimeout(700); expect((await playing(page)).length).toBe(first + 1);
  await page.evaluate(() => window.__yt.at(59.9)); await expect(rows(page).nth(2)).toHaveClass(/now/); await page.evaluate(() => window.__yt.at(20)); await page.waitForTimeout(500); await expect(rows(page).nth(2)).toHaveClass(/now/);
});
test("(1.4) mientras se escribe, el menú de abajo se quita de en medio", async ({ page }) => {
  await page.goto("/"); const tabs = page.locator("nav.tabs"), text = page.getByRole("textbox", { name: "Tu petición" }); await expect(tabs).toBeVisible(); await text.focus(); await expect(tabs).toBeHidden(); await text.blur(); await expect(tabs).toBeVisible(); await page.getByRole("slider", { name: "Duración" }).focus(); await expect(tabs).toBeVisible();
});
test("(1.7) vídeo reducido: pausa a mano y se amplía tocando el título; en horizontal tampoco baja de 200 × 200", async ({ page }) => {
  await list(page); const player = page.locator(".player"); await player.getByRole("button", { name: "Pausar" }).click(); await player.getByRole("button", { name: "Reproducir" }).click(); await expect(player.getByRole("button", { name: "Pausar" })).toBeVisible();
  const big = async () => { const s = await box(page.locator(".player .frame")); expect(s.width).toBeGreaterThanOrEqual(200); expect(s.height).toBeGreaterThanOrEqual(200); return s }; await page.setViewportSize({ width: 852, height: 393 }); await big(); await player.getByRole("button", { name: /^Ampliar/ }).click(); expect((await big()).height).toBeGreaterThan(380); await expect(player.getByRole("button", { name: "Siguiente" })).toBeInViewport(); expect(await tiny(page)).toEqual([]);
});
test("(1.7) ninguna hoja tapa el vídeo, y la velocidad cambia con un toque", async ({ page }) => {
  await list(page); const frame = page.locator(".player .frame"), dialog = page.getByRole("dialog"), apart = async () => { const [v, d] = [await box(frame), await box(dialog)]; return d.y >= v.y + v.height - 1 || d.y + d.height <= v.y + 1 || d.x >= v.x + v.width - 1 || d.x + d.width <= v.x + 1 };
  await rows(page).nth(0).getByRole("button", { name: /^Opciones/ }).click(); expect(await apart(), "reducido").toBe(true); await dialog.getByRole("button", { name: "Cerrar" }).click(); await page.locator(".player").getByRole("button", { name: /^Ampliar/ }).click();
  for (const [width, height] of [[393, 662], [852, 393]]){ await page.setViewportSize({ width, height }); await page.locator(".player").getByRole("button", { name: "Más", exact: true }).click(); expect(await apart(), `ampliado a ${width}`).toBe(true); await dialog.getByRole("button", { name: "Cerrar" }).click() }
  await page.locator(".player").getByRole("button", { name: /^Velocidad: 1×/ }).click(); await expect(page.locator(".player").getByRole("button", { name: /^Velocidad: 1,25×/ })).toHaveText("1,25×");
});
test("(1.7) vídeo: cambiar de pantalla no lo corta ni lo vuelve a cargar", async ({ page }) => {
  await list(page); await expect.poll(() => playing(page)).toHaveLength(1);
  await page.evaluate(() => { document.querySelector(".player iframe").dataset.mark = "1" }); await tab(page, "Ajustes").click(); await expect(page.locator(".player iframe[data-mark='1']")).toBeVisible(); expect(await playing(page)).toHaveLength(1);
});
test("(1.8) resumen en español: suena sin vídeo, con barra fina y datos para la pantalla de bloqueo", async ({ page }) => {
  await list(page); await page.getByRole("button", { name: "Resumen en español" }).click(); await expect(page.locator(".mini")).toBeVisible(); await expect(page.locator(".mini")).toContainText("1 de ");
  await expect.poll(() => page.evaluate(() => { const a = document.querySelector("audio"); return !a.paused && !a.loop && a.duration > 2 })).toBe(true); await expect.poll(() => page.evaluate(() => navigator.mediaSession.metadata?.title || "")).not.toBe(""); await expect(page.locator(".player")).toBeHidden();
  await page.locator(".mini").getByRole("button", { name: "Siguiente" }).click(); await expect(page.locator(".mini")).toContainText("2 de ");
});
test("(1.8) resumen ampliado: votar, volver al anterior, moverse y leer el texto", async ({ page }) => {
  await list(page); await page.getByRole("button", { name: "Resumen en español" }).click(); await page.locator(".mini").getByRole("button", { name: "Siguiente" }).click(); await expect(page.locator(".mini")).toContainText("2 de "); await page.locator(".mini").getByRole("button", { name: /^Ampliar/ }).click(); const main = page.locator("main"); await expect(page.locator(".mini")).toBeHidden(); await expect(main).toContainText("2 de "); await expect(main).toContainText("Este vídeo cuenta"); await expect(main).toContainText(/hecho con IA/);
  await main.getByRole("button", { name: "Me gusta", exact: true }).click(); await expect(main.getByRole("button", { name: "Me gusta", exact: true })).toHaveAttribute("aria-pressed", "true"); await expect(main.getByRole("slider", { name: "Avance" })).toBeVisible(); expect(await tiny(page)).toEqual([]);
  await main.getByRole("button", { name: "Anterior" }).click(); await expect(main).toContainText("1 de "); await main.getByRole("button", { name: "Volver" }).click(); await expect(page.locator(".mini")).toBeVisible();
});
test("(1.8) resumen ampliado: debajo está la lista; tocar uno anterior lo pone y sigue desde ahí", async ({ page }) => {
  // Cada resumen con un largo distinto, como en la realidad.
  await page.route("**/api/voice", async r => { try { const reply = await r.fetch(), info = await reply.json(); info.script = "Palabras de prueba. ".repeat(5 + 9 * (parseInt(info.id.replace(/\D/g, "")) % 4)); await r.fulfill({ json: info }) } catch {} }); // si la prueba acaba a media petición, no pasa nada
  await list(page); await page.getByRole("button", { name: "Resumen en español" }).click(); const mini = page.locator(".mini"), main = page.locator("main"), n = await rows(page).count(); for (const k of [2, 3, 4]){ await mini.getByRole("button", { name: "Siguiente" }).click(); await expect(mini).toContainText(`${k} de ${n}`) }
  await mini.getByRole("button", { name: /^Ampliar/ }).click(); await expect(main.getByRole("heading", { name: "La lista" })).toBeVisible(); await expect(rows(page)).toHaveCount(n); await expect(rows(page).nth(3)).toHaveClass(/now/); await expect(main).toContainText("Palabras de prueba"); expect(await tiny(page)).toEqual([]);
  await rows(page).nth(6).scrollIntoViewIfNeeded(); await page.evaluate(() => scrollBy(0, 200)); const place = async () => (await box(rows(page).nth(5))).y, before = await place(); await main.getByRole("button", { name: "Siguiente" }).click(); await expect(rows(page).nth(4)).toHaveClass(/now/); await expect(main.locator(".script")).toContainText("Palabras"); expect(Math.abs(await place() - before)).toBeLessThan(2);
  await rows(page).nth(1).locator(".open").click(); await expect(main.locator(".now-info")).toContainText(`2 de ${n}`); await expect(rows(page).nth(1)).toHaveClass(/now/); expect(await page.evaluate(() => scrollY)).toBe(0); expect(new URL(page.url()).hash).toBe("#/sonando"); await expect.poll(() => page.evaluate(() => { const a = document.querySelector("audio"); return !a.paused && !a.loop })).toBe(true);
  await main.getByRole("button", { name: "Siguiente" }).click(); await expect(main.locator(".now-info")).toContainText(`3 de ${n}`); await expect(page.locator(".player")).toBeHidden();
});
test("(1.8) resumen ampliado: se copia el texto del que suena, y de una vez los de la lista que ya están hechos", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]); await list(page); await page.getByRole("button", { name: "Resumen en español" }).click(); await page.locator(".mini").getByRole("button", { name: /^Ampliar/ }).click(); const main = page.locator("main"), n = await rows(page).count(), clip = () => page.evaluate(() => navigator.clipboard.readText());
  await main.getByRole("button", { name: "Copiar el texto" }).click(); await expect(page.locator("#status")).toHaveText("Texto copiado."); const one = await clip(); expect(one).toMatch(/^OpenAI presenta un modelo[^\n]*\n\S.* · https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}\n\nEste vídeo cuenta/); expect(await tiny(page)).toEqual([]);
  await main.getByRole("button", { name: "Copiar los de toda la lista" }).click(); await expect(page.locator("#status")).toHaveText(new RegExp(`^Copiados \\d+ de ${n}\\. Los demás aún no se han generado\\.$`)); const all = await clip(); expect(all.startsWith("Novedades de IA\n\n———\n\n")).toBe(true); expect(all.split("———").length).toBeGreaterThanOrEqual(3); expect(all).toContain(one);
});
test("(1.9) Biblioteca: pedir otra lista no borra la anterior, y se sigue por donde ibas", async ({ page }) => {
  await list(page); await heard(page, () => rows(page).nth(2).locator(".open").click()); await page.getByRole("button", { name: "Ver la lista" }).click(); await list(page, "canciones tranquilas");
  await tab(page, "Biblioteca").click(); await expect(rows(page)).toHaveCount(2); await expect(rows(page).filter({ hasText: "Tarde mediterránea" })).toBeVisible(); await rows(page).filter({ hasText: "Novedades de IA" }).locator(".open").click(); await expect(page.locator("main .btn.sun")).toContainText("Seguir por el 3 de");
  await page.waitForTimeout(400); await page.goto("/"); await expect(page.getByRole("heading", { name: "Seguir escuchando" })).toBeVisible();
});
test("(1.9) pegar canciones", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: /pega una lista de canciones/ }).click(); await page.getByRole("textbox", { name: "Canciones" }).fill("1. Rosalía - Malamente\n2. Radiohead - No Surprises"); await page.getByRole("button", { name: /^Buscar/ }).click(); await expect(rows(page)).toHaveCount(2); await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rosalía y Radiohead");
});
test("(1.10) Ajustes: gustos, idiomas, uso y gasto real", async ({ page }) => {
  await page.goto("/#/ajustes"); await expect(page.locator("main")).toContainText(/Quedan? \d+|\d+ de 100/); await expect(page.locator("main")).toContainText("3,20 $"); await page.getByRole("button", { name: /^Tus gustos/ }).click(); await page.getByRole("textbox", { name: /preferencias|gustos/i }).fill("Nada de bebés"); await page.getByRole("checkbox", { name: "Inglés" }).uncheck(); await page.waitForTimeout(400); await page.reload(); await expect(page.getByRole("textbox", { name: /preferencias|gustos/i })).toHaveValue("Nada de bebés"); await expect(page.getByRole("checkbox", { name: "Inglés" })).not.toBeChecked();
});
test("(1.9) otro dispositivo ve lo mismo, y sin código solo se ve la pantalla de acceso", async ({ page, browser, baseURL }) => {
  await list(page); await page.waitForTimeout(2500); const other = await browser.newContext({ baseURL }), p = await other.newPage(); await p.goto("/"); await expect(p.getByRole("textbox", { name: "Tu petición" })).toHaveCount(0); await p.getByLabel("Código de acceso").fill("codigo-de-prueba-largo-1234"); await p.getByRole("button", { name: "Entrar" }).click(); await tab(p, "Biblioteca").click(); await expect(p.locator("main .rows > li")).toHaveCount(1); await other.close();
});
test("(1.12) compartir: quien recibe el enlace ve la lista sin código", async ({ page, browser, baseURL }) => {
  await list(page); await page.getByRole("button", { name: "Más opciones" }).click(); await page.getByRole("button", { name: /^Compartir/ }).click(); const link = await page.getByRole("textbox", { name: "Enlace para compartir" }).inputValue(); expect(link.length).toBeLessThan(6000);
  const other = await browser.newContext({ baseURL }), p = await other.newPage(); await p.goto(link); await expect(p.getByRole("heading", { level: 1 })).toHaveText("Novedades de IA"); await expect(p.locator("main .rows > li").first()).toBeVisible(); await other.close();
});
test("(1.10) nada se sale por los lados y todo botón tiene nombre", async ({ page }) => {
  await list(page); const here = new URL(page.url()).hash;
  for (const hash of ["#/", here, "#/biblioteca", "#/ajustes"]) for (const width of [320, 393, 820]){
    await page.setViewportSize({ width, height: 700 }); await page.goto("/" + hash); await page.waitForTimeout(150); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), hash + " a " + width).toBeLessThanOrEqual(0);
    expect(await page.locator("button:visible, a:visible").evaluateAll(els => els.filter(e => !(e.getAttribute("aria-label") || e.textContent).trim()).map(e => e.outerHTML.slice(0, 90))), hash).toEqual([]);
  }
});
test("(1.10) todo se puede tocar con el dedo", async ({ page }) => {
  await list(page); const here = new URL(page.url()).hash; for (const hash of ["#/", here, "#/biblioteca", "#/ajustes", "#/gustos", "#/pegar"]){ await page.goto("/" + hash); await expect(page.locator("main h1")).toBeVisible(); await page.waitForTimeout(150); expect(await tiny(page), hash).toEqual([]) }
});
test("(1.4) @ordenador el menú va a la izquierda y no tapa nada", async ({ page }) => { await page.goto("/"); const nav = await box(page.locator("nav.tabs")), text = await box(page.getByRole("textbox", { name: "Tu petición" })); expect(nav.x).toBeLessThan(40); expect(nav.width).toBeLessThan(260); expect(text.x).toBeGreaterThan(nav.x + nav.width) });
