import { defineConfig } from "@playwright/test";
const PORT = Number(process.env.PUERTO || 8790); // cada puerto tiene su servidor y su base de datos: así se pueden pasar varias partes a la vez
// Se prueba con el servidor de verdad (en local) y servicios de mentira. El tamaño es el de un iPhone con las barras del navegador.
export default defineConfig({
  testDir: "tests/e2e", outputDir: "test-results/" + PORT, fullyParallel: true, workers: 1, retries: 0, timeout: 20_000, expect: { timeout: 5_000 }, reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, locale: "es-ES", timezoneId: "Europe/Madrid", screenshot: "only-on-failure" },
  webServer: { command: "npm run dev:fake", url: `http://localhost:${PORT}`, reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: "movil", use: { channel: "chrome", viewport: { width: 393, height: 662 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, grepInvert: /@ordenador/ },
    { name: "ordenador", use: { channel: "chrome", viewport: { width: 1280, height: 800 } }, grep: /@ordenador/ },
    // Lo más parecido al iPhone. Necesita «npx playwright install webkit» una vez. Se activa con WEBKIT=1 npm run e2e
    ...(process.env.WEBKIT ? [{ name: "webkit", use: { browserName: "webkit", viewport: { width: 393, height: 662 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, grepInvert: /@ordenador/ }] : []),
  ],
});
