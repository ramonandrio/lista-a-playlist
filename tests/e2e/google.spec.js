// Qué significa «hecho» al guardar en YouTube (1.11) e importar suscripciones (2.2). Google es siempre de mentira.
import { expect, test, tiny } from "./helpers.js";

const video = n => ({ id: "v" + String(n).padStart(10, "0"), title: "Vídeo " + n, channel: "Canal", channelId: "UCx", thumb: "https://i.ytimg.com/vi/x/default.jpg", date: "2026-12-20", sec: 60, views: 10, short: true });
const items = n => Array.from({ length: n }, (_, i) => ({ key: "k" + i, q: "", options: [video(i + 1)], sel: 0, on: true }));

// Un YouTube en memoria. «hook(petición)» puede contestar otra cosa: {status, reason}, "cortar" o "cortar-despues".
async function fakeYoutube(page, { channel = "UCyo", hook = () => null, pages = [[]] } = {}){
  const yt = { playlists: [], added: [], calls: [] };
  await page.route("https://www.googleapis.com/youtube/v3/**", async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname.split("/").pop(), method = request.method(), params = url.searchParams;
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
    const send = (json, status = 200) => route.fulfill({ status, json, headers: { "Access-Control-Allow-Origin": "*" } });
    const body = method === "POST" ? request.postDataJSON() : null, call = { path, method, params, body, auth: request.headers().authorization };
    yt.calls.push(call);
    const other = await hook(call);
    if (other === "cortar") return route.abort();
    if (other && other !== "cortar-despues") return send({ error: { message: other.reason, errors: [{ reason: other.reason }] } }, other.status);
    if (path === "channels") return send({ items: channel ? [{ id: channel, snippet: { title: "Yo" } }] : [] });
    if (path === "playlists" && body){ yt.playlists.push(body); return send({ id: "PL" + yt.playlists.length }) }
    if (path === "playlists") return send({ items: [{ id: params.get("id") }] });
    if (path === "playlistItems" && body){ yt.added.push(body.snippet.resourceId.videoId); return other ? route.abort() : send({ id: "i" }) }
    if (path === "playlistItems") return send({ items: yt.added.includes(params.get("videoId")) ? [{ id: "i" }] : [] });
    if (path === "subscriptions"){
      const n = Number(params.get("pageToken") || 0);
      return send({ nextPageToken: n + 1 < pages.length ? String(n + 1) : undefined, items: pages[n].map(([id, title]) => ({ snippet: { title, resourceId: { channelId: id } } })) });
    }
    return send({ error: { message: "No previsto: " + path } }, 404);
  });
  return yt;
}

async function openSheet(page, n = 3){
  await page.goto("/#/biblioteca");
  await page.evaluate(async list => {
    const { docs } = await import("/js/session.js");
    docs.put("list", "lista1", list);
    (await import("/js/ui/save.js")).openSave("lista1");
  }, { name: "Novedades de IA", type: "shorts", items: items(n), youtube: null });
}
const sheet = page => page.locator("#sheet");
const saveButton = page => sheet(page).getByRole("button", { name: "Conectar y guardar" });
const youtubeOf = page => page.evaluate(async () => (await import("/js/session.js")).docs.get("list", "lista1").youtube);
const ids = n => Array.from({ length: n }, (_, i) => video(i + 1).id);

test("(1.11) guarda la lista entera", async ({ page }) => {
  const yt = await fakeYoutube(page);
  await openSheet(page);
  await sheet(page).getByRole("textbox", { name: "Nombre" }).fill("Mi <copia>");
  await sheet(page).getByRole("button", { name: "Oculta" }).click();
  expect(await tiny(page)).toEqual([]);
  await saveButton(page).click();
  await expect(sheet(page).getByRole("status")).toHaveText("Guardado en YouTube: 3 vídeos.");
  await expect(sheet(page).getByRole("link", { name: "Abrir en YouTube" })).toHaveAttribute("href", "https://www.youtube.com/playlist?list=PL1");
  expect(yt.playlists).toEqual([{ snippet: { title: "Mi copia" }, status: { privacyStatus: "unlisted" } }]);
  expect(yt.added).toEqual(ids(3));
  expect(yt.calls[0].auth).toBe("Bearer T");
  expect(await youtubeOf(page)).toEqual({ id: "PL1", channel: "UCyo", added: ids(3) });
  const stored = await page.evaluate(async () => JSON.stringify([localStorage, (await import("/js/session.js")).docs.list("pref")]));
  expect(stored).not.toContain('"T"');
});

test("(1.11) falla a mitad y al repetir sigue sin duplicar", async ({ page }) => {
  let posts = 0;
  const yt = await fakeYoutube(page, { hook: c => c.method === "POST" && c.path === "playlistItems" && ++posts === 3 ? { status: 403, reason: "quotaExceeded" } : null });
  await openSheet(page, 4);
  await saveButton(page).click();
  await expect(sheet(page).getByRole("status")).toContainText("límite diario de YouTube");
  await expect(sheet(page)).toContainText("2 de 4 ya están en YouTube");
  expect((await youtubeOf(page)).added).toEqual(ids(2));
  await saveButton(page).click();
  await expect(sheet(page).getByRole("status")).toHaveText("Guardado en YouTube: 4 vídeos.");
  expect(yt.playlists).toHaveLength(1);
  expect(yt.added).toEqual(ids(4));
});

test("(1.11) si no se sabe si un vídeo entró, lo comprueba antes de repetir", async ({ page }) => {
  let posts = 0;
  const yt = await fakeYoutube(page, { hook: c => c.method === "POST" && c.path === "playlistItems" && ++posts === 2 ? "cortar-despues" : null });
  await openSheet(page);
  await saveButton(page).click();
  await expect(sheet(page).getByRole("status")).toHaveText("Guardado en YouTube: 3 vídeos.");
  expect(yt.added).toEqual(ids(3));
});

test("(1.11) un vídeo que ya no está no detiene a los demás", async ({ page }) => {
  const yt = await fakeYoutube(page, { hook: c => c.body?.snippet.resourceId?.videoId === video(2).id ? { status: 404, reason: "videoNotFound" } : null });
  await openSheet(page);
  await saveButton(page).click();
  await expect(sheet(page)).toContainText("Vídeo 2. Ese vídeo no está disponible.");
  await expect(sheet(page).getByRole("status")).toHaveText("Guardado en YouTube: 2 vídeos.");
  expect(yt.added).toEqual([video(1).id, video(3).id]);
});

test("(1.11) la cuenta no tiene canal", async ({ page }) => {
  const yt = await fakeYoutube(page, { channel: "" });
  await openSheet(page);
  await saveButton(page).click();
  await expect(sheet(page).getByRole("status")).toContainText("necesita un canal de YouTube");
  await expect(sheet(page).getByRole("link", { name: "Crear un canal" })).toHaveAttribute("href", "https://www.youtube.com/create_channel");
  await expect(sheet(page).getByRole("button", { name: "Elegir otra cuenta" })).toBeVisible();
  expect(await tiny(page)).toEqual([]);
  expect(yt.playlists).toHaveLength(0);
});

const UC = letter => "UC" + letter.repeat(22);
const boxes = page => page.locator("main").getByRole("checkbox");

// El YouTube de mentira del servidor siempre contesta el mismo canal: aquí se contesta lo pedido.
async function fakeChannels(page){
  const asked = [];
  await page.route("**/api/yt/channels?**", route => {
    const wanted = new URL(route.request().url()).searchParams.get("id").split(",");
    asked.push(wanted);
    route.fulfill({ json: { items: wanted.map(id => ({ id, snippet: { title: "Canal " + id[2], customUrl: "@" + id[2] }, contentDetails: { relatedPlaylists: { uploads: "UU" + id.slice(2) } } })) } });
  });
  return asked;
}
async function importSubscriptions(page){
  await page.goto("/#/suscripciones");
  await page.getByRole("button", { name: "Traer mis suscripciones" }).click();
}

test("(2.2) dos páginas de suscripciones y elegir dos", async ({ page }) => {
  const yt = await fakeYoutube(page, { pages: [[[UC("a"), "Astronomía"], [UC("b"), "Biología"]], [[UC("c"), "Cocina"], [UC("d"), "Física"]]] });
  const asked = await fakeChannels(page);
  await page.goto("/#/biblioteca");
  await page.evaluate(async id => { (await import("/js/session.js")).docs.put("source", id, { name: "Cocina", on: true }) }, UC("c"));
  await importSubscriptions(page);
  await expect(boxes(page)).toHaveCount(3);
  for (const box of await boxes(page).all()) await expect(box).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Seguir canales" })).toBeDisabled();
  const query = yt.calls.filter(c => c.path === "subscriptions").map(c => Object.fromEntries(c.params));
  expect(query).toEqual([{ part: "snippet", mine: "true", maxResults: "50", order: "alphabetical" }, { part: "snippet", mine: "true", maxResults: "50", order: "alphabetical", pageToken: "1" }]);
  await page.getByRole("checkbox", { name: "Astronomía" }).check();
  await page.getByRole("searchbox", { name: "Filtrar" }).fill("fisica");
  await expect(boxes(page)).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Física" }).check();
  await page.getByRole("searchbox", { name: "Filtrar" }).fill("zzz");
  await expect(page.getByText("Ningún canal coincide.")).toBeVisible();
  await page.getByRole("searchbox", { name: "Filtrar" }).fill("");
  expect(await tiny(page)).toEqual([]);
  await page.getByRole("button", { name: "Seguir 2 canales" }).click();
  await expect(page).toHaveURL(/#\/fuentes$/);
  expect(asked).toEqual([[UC("a"), UC("d")]]);
  const sources = await page.evaluate(async () => (await import("/js/session.js")).docs.list("source").map(s => [s.id, s.data]));
  expect(sources).toHaveLength(3);
  expect(Object.fromEntries(sources)[UC("d")]).toEqual({ name: "Canal d", handle: "@d", thumb: "", uploads: "UU" + "d".repeat(22), on: true });
});

test("(2.2) pide los datos de los canales de 50 en 50", async ({ page }) => {
  const many = Array.from({ length: 51 }, (_, i) => ["UC" + String(i).padStart(22, "0"), "Canal " + i]);
  await fakeYoutube(page, { pages: [many] });
  const asked = await fakeChannels(page);
  await importSubscriptions(page);
  await expect(boxes(page)).toHaveCount(51);
  for (const box of await boxes(page).all()) await box.check();
  await page.getByRole("button", { name: "Seguir 51 canales" }).click();
  await expect(page).toHaveURL(/#\/fuentes$/);
  expect(asked.map(a => a.length)).toEqual([50, 1]);
});

test("(2.2) una cuenta sin suscripciones deja elegir otra", async ({ page }) => {
  await fakeYoutube(page);
  await importSubscriptions(page);
  await expect(page.getByRole("status").filter({ hasText: "Esta cuenta no tiene suscripciones" })).toBeVisible();
  await page.evaluate(() => {
    const real = google.accounts.oauth2.initTokenClient;
    google.accounts.oauth2.initTokenClient = c => { const client = real(c); return { requestAccessToken(o){ window.prompted = o.prompt; client.requestAccessToken() } } };
  });
  await page.getByRole("button", { name: "Elegir otra cuenta" }).click();
  await expect.poll(() => page.evaluate(() => window.prompted)).toBe("select_account");
  await expect(page.getByRole("status").filter({ hasText: "Esta cuenta no tiene suscripciones" })).toBeVisible();
  expect(await tiny(page)).toEqual([]);
});
