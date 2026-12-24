// Arranca la web entera con YouTube y OpenRouter de mentira y una base de datos vacía. Código de acceso: codigo-de-prueba-largo-1234
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
const PORT = Number(process.env.PUERTO || 8790), FAKES = PORT + 9, DATA = ".wrangler/pruebas-" + PORT;
rmSync(DATA, { recursive: true, force: true });
const env = { ...process.env, PUERTO: String(PORT), WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" }, vars = { ACCESS_CODE: "codigo-de-prueba-largo-1234", YOUTUBE_API_KEY: "y", OPENROUTER_API_KEY: "o", GOOGLE_CLIENT_ID: "prueba.apps.googleusercontent.com", OPENROUTER_BASE: `http://127.0.0.1:${FAKES}/or`, YOUTUBE_BASE: `http://127.0.0.1:${FAKES}/yt`, MONTHLY_LIMIT_USD: "15" };
const children = [
  spawn(process.execPath, ["tests/fakes/services.mjs"], { stdio: "inherit", env }),
  spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--inspector-port", String(PORT + 5), "--test-scheduled", "--persist-to", DATA, ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])], { stdio: "inherit", env }),
];
const stop = () => { for (const c of children) c.kill(); process.exit() };
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, stop);
for (const c of children) c.on("exit", stop);
