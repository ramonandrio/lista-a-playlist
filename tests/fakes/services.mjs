// YouTube y OpenRouter de mentira para probar la web entera sin gastar nada. Los usa «npm run dev:fake» y las pruebas de pantalla.
// Lo que contiene la petición decide la respuesta:  "canciones" → música · "receta" → no es una lista · "mis canales" → solo los canales que sigue · "lento" → tarda 4 s · "sin saldo" → error 402
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const voice = readFileSync(new URL("./voz.mp3", import.meta.url)), UC = c => "UC" + c.repeat(22);
const TITLES = ["OpenAI presenta un modelo que trabaja solo durante horas", "Nemotron, la IA de Nvidia, cabe en un pen drive y funciona sin internet", "Prompt injection: el ataque más peligroso", "Cómo aprende una IA, explicado en 60 segundos", "HOY SÍ SE ENOJÓ EL BEBÉ #ia #shorts", "Los agentes de IA ya reservan tus viajes", "Gemini 4 frente a GPT: la comparativa honesta", "Por qué tu empresa no saca partido a la IA", "La ley europea de IA en un minuto", "Qué es un token & por qué importa"];
const CHANNELS = ["DotCSV", "Inteligencia Artesanal", "Xataka", "Canal de ejemplo"];
// Los identificadores dicen qué son: "s" short, "c" canción, "L" disco entero, "h" horizontal, "bad" no se puede reproducir fuera de YouTube.
const video = id => {
  const n = Number(/\d+/.exec(id)?.[0] || 0), song = "cL".includes(id[0]), wide = song || id[0] === "h", ch = n % CHANNELS.length;
  return { id, snippet: { title: song ? "Canción " + n : TITLES[n % TITLES.length], channelTitle: CHANNELS[ch], channelId: UC("abcd"[ch]), publishedAt: new Date(Date.now() - (n % 9) * 864e5 - 36e5).toISOString(), thumbnails: { medium: { url: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` } } },
    contentDetails: { duration: id[0] === "L" ? "PT1H2M" : song ? "PT4M" : `PT${40 + n % 20}S` }, statistics: { viewCount: String(1000 + n) }, player: { embedWidth: wide ? "720" : "405", embedHeight: wide ? "405" : "720" } };
};
const plan = t => /canciones/i.test(t) ? { kind: "songs", name: "Tarde mediterránea", songs: Array.from({ length: 12 }, (_, i) => ({ artist: "Artista " + (i % 5), title: "Tema " + i })) } : /mis canales/i.test(t) ? { kind: "shorts", name: "Lo nuevo de tus canales", sources: "only" } : /receta/i.test(t) ? { kind: "none", message: "Puedo preparar listas de canciones o de shorts." } : { kind: "shorts", name: "Novedades de IA", searches: ["novedades IA", "AI news"], days: 7 };
const say = n => Array.from({ length: n }, (_, i) => "palabra" + i).join(" ") + ".";
function answer(kind, text){
  if (kind === "plan") return { minutes: 0, songs: [], searches: [], order: "relevance", days: 0, language: "", channels: [], message: "", name: "", sources: "mix", ...plan(/Request: (.*)/.exec(text)?.[1] || "") };
  if (kind === "pick") return { keep: text.split("\n").filter(l => /^\d+\. /.test(l) && !/BEBÉ/.test(l)).map(l => parseInt(l)) };
  if (kind === "tune") return { searches: ["novedades IA hoy", "AI news"], why: "He cambiado la primera: saltas casi todo lo que trae." };
  if (kind === "brief") return { seen: true, script: "Este vídeo cuenta, en pocas palabras, una novedad de prueba." };
  if (kind === "note") return { seen: true, what: "El vídeo presenta una novedad.", claims: [{ text: "El modelo cuesta 10 euros al mes", type: "fact" }], kind: "news", topic: "novedad de prueba" };
  if (kind === "outline"){ const n = (text.match(/^\d+\. /gm) || []).length; return { title: "Lo último en IA", chapters: [{ title: "Un modelo que trabaja solo", videos: [1, 2].filter(x => x <= n), minutes: 2, angle: "" }, { title: "Agentes que reservan viajes", videos: [3].filter(x => x <= n), minutes: 1, angle: "" }], checks: [{ chapter: 1, claim: "Cuesta 10 euros al mes", query: "precio modelo" }, { chapter: 2, claim: "Reserva viajes solo", query: "agentes viajes" }], dropped: [] } }
  if (kind === "check") return /viajes/.test(text) ? { verdict: "unclear", note: "Solo lo cuenta el vídeo.", sources: [] } : { verdict: "confirmed", note: "Es el precio oficial.", sources: [{ title: "Web oficial", url: "https://example.com/precio" }] };
  if (kind === "script"){ const total = Number(/Total: about (\d+)/.exec(text)?.[1] || 450), titles = [...text.matchAll(/^\d+\. (.*?) \(about/gm)].map(m => m[1]), duo = /22 turns/.test(text); return { chapters: titles.map(title => ({ title, turns: [{ who: "A", text: say(Math.round(total / titles.length)) }, ...(duo ? [{ who: "B", text: "¿Y eso?" }] : [])] })) } }
}
const PORT = Number(process.env.PUERTO || 8790) + 9;
createServer(async (q, s) => {
  const u = new URL(q.url, "http://x"), p = u.searchParams, name = u.pathname.split("/").pop(); let body = ""; for await (const c of q) body += c;
  const send = (d, status = 200) => { s.writeHead(status, { "Content-Type": "application/json" }); s.end(JSON.stringify(d)) };
  if (name === "speech"){ s.writeHead(200, { "Content-Type": "audio/mpeg" }); return s.end(voice) }
  if (name === "key") return send({ data: { usage_daily: .21, usage_monthly: 3.2, limit: 15, limit_remaining: 11.8 } });
  if (name === "models") return send({ data: [["anthropic/claude-opus-5.6", "Claude Opus 5.6", 4e-6, 2e-5], ["anthropic/claude-haiku-5.5", "Claude Haiku 5.5", 1e-7, 5e-7], ["x/imagen", "Solo imágenes", 0, 0]].map(([id, n, a, b]) => ({ id, name: n, pricing: { prompt: String(a), completion: String(b) }, supported_parameters: id === "x/imagen" ? [] : ["structured_outputs"], architecture: { output_modalities: ["text"] } })) });
  if (name === "search"){ const base = 20 * (p.get("pageToken") ? 2 : 0) + (p.get("q").startsWith("AI") ? 10 : 0), song = !p.get("q").includes("#shorts"), n = [...p.get("q")].reduce((t, c) => t + c.charCodeAt(0), 0) % 900; return send({ nextPageToken: p.get("pageToken") || song ? undefined : "p2", items: (song ? ["L" + n, "c" + n] : Array.from({ length: 10 }, (_, i) => (i === 9 ? "h" : "s") + (base + i))).map(id => ({ id: { videoId: id.padEnd(11, "x") } })) }) }
  if (name === "videos") return send({ items: p.get("id").split(",").map(video) });
  if (name === "channels") return send({ items: p.get("forHandle") === "@nadie" ? [] : [{ id: UC("a"), snippet: { title: "DotCSV", customUrl: "@dotcsv", thumbnails: { default: { url: "https://yt3.ggpht.com/a.jpg" } } }, contentDetails: { relatedPlaylists: { uploads: "UU" + "a".repeat(22) } } }] });
  if (name === "playlistItems") return send({ items: [100, 104, 108].map(n => ({ contentDetails: { videoId: ("s" + n).padEnd(11, "x"), videoPublishedAt: new Date(Date.now() - 36e5).toISOString() } })) });
  if (name !== "completions") return send({ error: { message: "No previsto: " + q.url } }, 404);
  const r = JSON.parse(body), kind = r.response_format.json_schema.name, c = r.messages[1].content, text = (typeof c === "string" ? c : c[0].text) + (kind === "script" ? r.messages[0].content : "");
  if (/sin saldo/i.test(text)) return send({ error: { code: 402, message: "Insufficient credits" } }, 402);
  setTimeout(() => send({ usage: { cost: .01, prompt_tokens: 9000 }, choices: [{ finish_reason: "stop", message: { content: JSON.stringify(answer(kind, text)) } }] }), /lento/i.test(text) ? 4000 : 120);
}).listen(PORT, "127.0.0.1", () => console.log("Servicios de prueba en http://127.0.0.1:" + PORT));
