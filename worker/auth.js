// Acceso con un único código. El navegador guarda una cookie que JavaScript no puede leer;
// la cookie lleva un resumen del código, nunca el código. Cambiar ACCESS_CODE cierra todos los dispositivos.
const hash = async text => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, "0")).join("");
const same = (a, b) => { // compara siempre todo, para no dar pistas por el tiempo que tarda
  if (a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
export const accessToken = code => hash("acceso-v1:" + code);
// Va en la dirección del podcast: la app Podcasts no sabe enviar cookies ni contraseñas.
export const feedToken = async code => (await hash("feed-v1:" + code)).slice(0, 40);

export async function isAllowed(request, env){
  const m = /(?:^|;\s*)acceso=([0-9a-f]{64})(?:;|$)/.exec(request.headers.get("Cookie") || "");
  return !!m && !!env.ACCESS_CODE && same(m[1], await accessToken(env.ACCESS_CODE));
}
export async function login(request, env){
  const { code, pair } = await request.json().catch(() => ({}));
  if (pair !== undefined){ // enlace o QR de «Usar en otro dispositivo»: vale una vez
    const key = "par/" + pair, good = /^[0-9a-f]{32}$/.test(String(pair)) && env.ACCESS_CODE && await env.AUDIO.get(key);
    if (!good) return Response.json({ error: "bad_link" }, { status: 401 });
    await env.AUDIO.delete(key);
    return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie(request, await accessToken(env.ACCESS_CODE), 400 * 86400) } });
  }
  if (!env.ACCESS_CODE || env.ACCESS_CODE.length < 20) return Response.json({ error: "no_code_set" }, { status: 500 });
  const token = await accessToken(String(code || "").trim());
  if (!same(token, await accessToken(env.ACCESS_CODE))) return Response.json({ error: "bad_code" }, { status: 401 });
  return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie(request, token, 400 * 86400) } });
}
// Un enlace para entrar en otro dispositivo sin teclear el código. Caduca a los diez minutos.
export async function pairing(env){
  const token = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
  await env.AUDIO.put("par/" + token, "1", { expirationTtl: 600 });
  return { token };
}
export const logout = request => Response.json({ ok: true }, { headers: { "Set-Cookie": cookie(request, "", 0) } });
// Safari no acepta «Secure» en http://localhost, así que solo se pone con https.
const cookie = (request, value, age) => `acceso=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}` + (new URL(request.url).protocol === "https:" ? "; Secure" : "");
