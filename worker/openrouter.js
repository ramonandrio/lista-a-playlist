// Llamadas a OpenRouter desde el servidor. La clave no sale nunca de aquí.
import { AIError, chatBody, readReply } from "../app/js/core/reply.js";
const base = env => env.OPENROUTER_BASE || "https://openrouter.ai/api/v1"; // OPENROUTER_BASE solo se usa en pruebas
export const orFetch = (env, path, init = {}) => fetch(base(env) + path, { ...init, headers: { Authorization: "Bearer " + env.OPENROUTER_API_KEY, "Content-Type": "application/json", ...init.headers } });

export async function ask(env, request){
  const r = await orFetch(env, "/chat/completions", { method: "POST", body: JSON.stringify(chatBody(request)) });
  return readReply(r.status, await r.json().catch(() => null));
}
// Voces de España comprobadas en diciembre de 2026. price: dólares por carácter; limit: caracteres por petición.
export const VOICES = {
  marta: { model: "microsoft/mai-voice-2.1-flash", voice: "es-ES-Marta:MAI-Voice-2.1-Flash", price: 0.000015, limit: 1800 },
  diana: { model: "deepgram/aura-2", voice: "aura-2-diana-es", price: 0.00003, limit: 1900 },
  alvaro: { model: "deepgram/aura-2", voice: "aura-2-alvaro-es", price: 0.00003, limit: 1900 },
};
export async function speak(env, text, who = "marta"){
  const v = VOICES[who], r = await orFetch(env, "/audio/speech", { method: "POST", body: JSON.stringify({ model: v.model, voice: v.voice, input: text, response_format: "mp3" }) });
  if (!r.ok) throw new AIError("voice", r.status === 402 ? "Se ha acabado el saldo para crear la voz." : `No se ha podido crear la voz (error ${r.status}).`, [401, 402, 403].includes(r.status));
  return { bytes: new Uint8Array(await r.arrayBuffer()), cost: text.length * v.price }; // coste estimado: esta llamada no lo devuelve
}
// Gasto real de la clave, según OpenRouter.
export async function spending(env){
  const r = await orFetch(env, "/key"), d = (await r.json().catch(() => null))?.data;
  return r.ok && d ? { today: d.usage_daily ?? null, month: d.usage_monthly ?? null, limit: d.limit ?? null, remaining: d.limit_remaining ?? null } : null;
}
