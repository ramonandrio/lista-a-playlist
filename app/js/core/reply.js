// Peticiones a los modelos y lectura de sus respuestas. Lo usan el navegador (a través de /api/ai/chat) y el servidor.
export class AIError extends Error {
  constructor(code, message, fatal = false){ super(message); this.name = "AIError"; this.code = code; this.fatal = fatal } // fatal: no sirve de nada reintentar
}
export const chatBody = ({ model, system, text, content, name, schema, maxTokens = 10000, provider, plugins }) => ({
  model, max_tokens: maxTokens, provider: { require_parameters: true, ...provider }, ...(plugins && { plugins }),
  messages: [{ role: "system", content: system }, { role: "user", content: content || text }],
  response_format: { type: "json_schema", json_schema: { name, strict: true, schema } },
});
const SAY = {
  401: ["key", "OpenRouter no acepta la clave. Revísala en Cloudflare.", true],
  424: ["key", "OpenRouter no acepta la clave. Revísala en Cloudflare.", true], // el 401, tal como lo reenvía el servidor
  402: ["credit", "Se ha acabado el saldo o el límite de tu clave de OpenRouter.", true],
  403: ["limit", "Has llegado al límite de gasto de tu clave de OpenRouter.", true],
  404: ["model", "Ese modelo no está disponible ahora. Elige otro en Ajustes.", true],
  429: ["busy", "Demasiadas peticiones a ese modelo. Espera un poco o elige otro."],
};
export function readReply(status, json){
  const choice = json?.choices?.[0], problem = json?.error || choice?.error;
  if (status >= 400 || problem){ // OpenRouter a veces devuelve el error con estado 200
    const code = status >= 400 ? status : Number(problem?.code) || 500;
    throw new AIError(...(SAY[code] || ["other", "El modelo ha fallado: " + (problem?.message || code)]));
  }
  if (choice?.finish_reason === "content_filter" || choice?.message?.refusal) throw new AIError("refused", "El modelo no ha querido hacerlo. Prueba a pedirlo de otra forma.");
  if (choice?.finish_reason === "length" || !choice?.message?.content) throw new AIError("cut", "El modelo no ha terminado. Prueba otra vez o elige otro en Ajustes.");
  let data;
  try { data = JSON.parse(choice.message.content.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")) } catch { throw new AIError("format", "El modelo no ha respondido con el formato esperado. Prueba otra vez o elige otro en Ajustes.") }
  const links = (choice.message.annotations || []).filter(a => a.type === "url_citation").map(a => ({ url: a.url_citation.url, title: a.url_citation.title || a.url_citation.url }));
  return { data, links, cost: Number(json.usage?.cost) || 0, promptTokens: json.usage?.prompt_tokens || 0 };
}
