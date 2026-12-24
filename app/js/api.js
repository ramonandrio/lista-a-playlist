// Todo lo que la web pide al servidor. Las claves viven allí; aquí solo viaja la cookie de acceso.
import { chatBody, readReply } from "./core/reply.js";
export class ApiError extends Error { constructor(status, code, message, fatal = false){ super(message); this.name = "ApiError"; this.status = status; this.code = code; this.fatal = fatal } }
let onLocked = () => {};
export const whenLocked = f => { onLocked = f }; // se llama si el código de acceso ha dejado de valer
async function send(path, { method = "GET", body, signal } = {}){
  let r;
  try { r = await fetch(path, { method, signal, headers: body ? { "Content-Type": "application/json" } : {}, body: body && JSON.stringify(body) }) }
  catch (e){ if (e.name === "AbortError") throw e; throw new ApiError(0, "offline", "No hay conexión. Prueba otra vez.") }
  if (r.status === 401 && path !== "/api/login"){ onLocked(); throw new ApiError(401, "login", "Escribe tu código de acceso.") }
  return r;
}
export async function api(path, options){
  const r = await send(path, options), j = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, j?.error || "server", j?.message || "Algo ha fallado. Prueba otra vez.", !!j?.fatal);
  return j;
}
export const yt = (name, params) => api(`/api/yt/${name}?${new URLSearchParams(params)}`);
export async function ask(request, signal){ const r = await send("/api/ai/chat", { method: "POST", body: chatBody(request), signal }); return readReply(r.status, await r.json().catch(() => null)) }
export async function voice(o){ // resumen hablado de un vídeo: {src, info: {script, seconds}}. Tarda entre 10 y 30 segundos la primera vez
  const info = await api("/api/voice", { method: "POST", body: { id: o.id, title: o.title, channel: o.channel, sec: o.sec } }), r = await send(`/api/voice/${o.id}.mp3`);
  if (!r.ok) throw new ApiError(r.status, "voice", "No se ha podido descargar el audio.");
  return { src: await r.blob(), info }; // descargado entero: así empieza al instante aunque el móvil esté bloqueado
}
