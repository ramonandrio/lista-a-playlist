// Los datos de la persona (listas, gustos, preferencias…), abiertos y sincronizados. Importar «docs» desde cualquier pantalla.
import { createDocs } from "./core/docs.js";
import { openDisk } from "./disk.js";
import { api } from "./api.js";
const disk = await openDisk();
export const docs = createDocs({ disk, send: (method, path, body) => api(path, { method, body }) });
await docs.open();
const quiet = () => docs.sync().catch(() => {}); // sin conexión o sin acceso: ya se reintentará
document.addEventListener("visibilitychange", () => quiet()); // al salir sube lo pendiente; al volver baja lo nuevo
addEventListener("online", quiet);
setInterval(() => { if (!document.hidden) quiet() }, 60_000);

// Salir de este dispositivo: sube lo pendiente, cierra el acceso y borra lo guardado aquí. Sin conexión da error y no borra nada.
export async function signOut(){ await docs.sync(); await api("/api/logout", { method: "POST" }); await disk.wipe(); try { localStorage.removeItem("dentro") } catch {} location.hash = ""; location.reload() }

export const DEFAULTS = { langs: ["es", "en"], note: "", model: "anthropic/claude-opus-5.6", minutes: 15, privacy: "private", rate: { shorts: 1, songs: 1 }, subs: { shorts: true, songs: false }, big: { shorts: true, songs: false }, mode: "video", format: "solo" };
export const prefs = () => ({ ...DEFAULTS, ...docs.get("pref", "general") });
export const setPrefs = change => docs.put("pref", "general", { ...prefs(), ...change });
