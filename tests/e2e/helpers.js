import { test as base, expect } from "@playwright/test";
import { fakePlayer } from "../fakes/youtube-player.js";
export const CODE = "codigo-de-prueba-largo-1234";
const PIXEL = Buffer.from("R0lGODlhAQABAIAAAP///wAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==", "base64");
export { expect };
// Cada prueba empieza con acceso y con la biblioteca vacía. Nada sale a internet: lo que no esté previsto hace fallar la prueba.
export const test = base.extend({
  welcomed: [true, { option: true }], // false: como alguien sin preferencias guardadas, que vería la bienvenida. Se elige con test.use({ welcomed: false })
  page: async ({ page, context, baseURL, welcomed }, use) => {
    const errors = [], blocked = [];
    page.on("pageerror", e => errors.push(e.message)); page.on("console", m => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
    await context.route(u => !u.href.startsWith(baseURL) && u.protocol.startsWith("http"), r => {
      const u = r.request().url();
      if (u === "https://www.youtube.com/iframe_api") return r.fulfill({ contentType: "text/javascript", body: fakePlayer });
      if (/i\.ytimg\.com|ggpht\.com/.test(u)) return r.fulfill({ contentType: "image/gif", body: PIXEL });
      if (u.startsWith("https://accounts.google.com/gsi/client")) return r.fulfill({ contentType: "text/javascript", body: "window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:c=>({requestAccessToken(){setTimeout(()=>c.callback({access_token:'T',expires_in:3600}),5)}})}}};" });
      blocked.push(u); return r.abort();
    });
    await context.route(baseURL + "/__banco", r => r.fulfill({ path: "tests/fakes/banco.html", contentType: "text/html" })); // página de pruebas: no se publica
    const api = context.request; expect((await api.post("/api/login", { data: { code: CODE } })).ok()).toBeTruthy();
    // Borra lo que dejara la prueba anterior. Llega por páginas, y como mucho se envían 100 de una vez.
    const old = []; let top = 0; /* top: la hora de la preferencia más reciente, borrada o no, para poder escribir encima */ for (let since = 0, more = true; more;){ const r = await (await api.get("/api/sync?since=" + since)).json(); old.push(...r.docs.filter(d => !d.gone)); top = Math.max(top, ...r.docs.filter(d => d.kind === "pref").map(d => d.at)); since = r.seq; more = r.more }
    while (old.length) await api.post("/api/sync", { data: { docs: old.splice(0, 100).map(d => ({ kind: d.kind, id: d.id, at: Math.max(Date.now(), d.at + 1), gone: true })) } });
    if (welcomed) await api.post("/api/sync", { data: { docs: [{ kind: "pref", id: "general", at: Math.max(Date.now(), top + 1), data: { welcomed: true } }] } }); // no es su primera vez: sin esto saldría la bienvenida
    await context.addInitScript(() => { try { localStorage.setItem("dentro", "1") } catch {} }); // ya ha entrado antes
    await use(page);
    expect(errors, "errores en la consola").toEqual([]); expect(blocked, "peticiones no previstas a internet").toEqual([]);
  },
});
export const box = async l => { await expect(l).toBeVisible(); return l.boundingBox() }; // espera a que se vea y la mide
// Lo que es demasiado pequeño para el dedo: menos de 44 × 44 px, o de 24 px de alto si es un enlace dentro de un texto. Tiene que salir vacío. Lo que se redibuja mientras se mide ya no está en la página, y no cuenta.
export const tiny = page => page.locator("button:visible, a:visible, input:visible, select:visible, textarea:visible").evaluateAll(els => els.filter(e => e.isConnected).map(e => [e, (e.type === "range" ? e.parentElement : e.closest("label") || e).getBoundingClientRect(), !!e.closest(".sources, p:not(.toast)")])
  .filter(([, r, inText]) => inText ? r.height < 24 : r.height < 44 || r.width < 44).map(([e, r]) => `${(e.getAttribute("aria-label") || e.textContent || e.type).trim().slice(0, 40)}: ${Math.round(r.width)} × ${Math.round(r.height)}`));
// Un dedo de verdad: baja en el primer punto, pasa por los demás y sube. Los puntos son [x, y], de 0 a 1 dentro del elemento.
export const finger = async (page, target, points) => {
  const r = await target.boundingBox(), cdp = await page.context().newCDPSession(page), at = ([x, y]) => [{ x: r.x + r.width * x, y: r.y + r.height * y }], send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await send("touchStart", at(points[0])); for (let n = 1; n < points.length; n++) for (let k = 1; k <= 5; k++) await send("touchMove", at(points[n].map((v, i) => points[n - 1][i] + (v - points[n - 1][i]) * k / 5))); await send("touchEnd", []);
};
export const ask = async (page, text) => { await page.goto("/"); await page.getByRole("textbox", { name: "Tu petición" }).fill(text); await page.getByRole("button", { name: /^Preparar/ }).click() };
