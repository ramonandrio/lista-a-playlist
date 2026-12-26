// «Escuchar en español»: el modelo ve el vídeo, escribe un resumen propio y una voz lo lee.
// El audio es independiente del vídeo: YouTube prohíbe ponerle otra pista de audio a sus vídeos.
import { AIError } from "../app/js/core/reply.js";
import { BRIEF, BRIEF_SHAPE, WATCHER } from "../app/js/core/prompts.js";
import { ask, speak } from "./openrouter.js";
import { cleanMp3, joinMp3 } from "./mp3.js";
import { audioResponse } from "./range.js";
export const VIDEO_ID = /^[\w-]{11}$/;
const TTL = { expirationTtl: 29 * 86400 };

// Un minuto de vídeo ocupa miles de tokens. Si la petición ha sido muy pequeña, el modelo no ha recibido el vídeo y se lo estaría inventando.
export const sawVideo = (reply, sec) => reply.data?.seen === true && (!reply.promptTokens || reply.promptTokens > 500 + Math.min(sec || 60, 60) * 20);
export const watch = (env, video, { system, name, schema, text }) => ask(env, { model: WATCHER, provider: { only: ["google-ai-studio"] }, system, name, schema,
  content: [{ type: "text", text }, { type: "video_url", video_url: { url: "https://www.youtube.com/watch?v=" + video.id } }] });

export async function makeVoice(env, video){
  const saved = await env.AUDIO.get(`voz/${video.id}.json`, "json");
  if (saved) return { ...saved, cached: true };
  const words = Math.round(Math.min(170, Math.max(50, (video.sec || 60) * 1.7)));
  const reply = await watch(env, video, { system: BRIEF, name: "brief", schema: BRIEF_SHAPE, text: `Channel: ${video.channel}\nTitle: ${video.title}\nLength of the briefing: about ${words} words.` });
  const script = String(reply.data?.script || "").trim().slice(0, 1800);
  if (!sawVideo(reply, video.sec) || !script) throw new AIError("unseen", "El modelo no ha podido ver este vídeo, así que no hay resumen.");
  const v = await speak(env, script), audio = joinMp3([cleanMp3(v.bytes)]), info = { id: video.id, script, seconds: audio.seconds, cost: reply.cost + v.cost, at: Date.now() };
  await env.AUDIO.put(`voz/${video.id}.mp3`, audio.bytes, TTL);
  await env.AUDIO.put(`voz/${video.id}.json`, JSON.stringify(info), TTL); // el .json se guarda al final: si existe, el audio también
  return { ...info, cached: false };
}
// Los textos de los resúmenes que ya están hechos, sin generar ninguno. ids: hasta 60 vídeos. Devuelve {id: texto}.
export async function scripts(env, ids){
  const wanted = [...new Set((Array.isArray(ids) ? ids : []).filter(id => VIDEO_ID.test(id || "")))].slice(0, 60);
  const found = await Promise.all(wanted.map(id => env.AUDIO.get(`voz/${id}.json`, "json")));
  return Object.fromEntries(found.filter(Boolean).map(v => [v.id, v.script]));
}
export async function sendAudio(request, env, key){
  const bytes = await env.AUDIO.get(key, "arrayBuffer");
  return bytes ? audioResponse(request, bytes, { etag: key + "-" + bytes.byteLength }) : new Response("No existe", { status: 404 });
}
