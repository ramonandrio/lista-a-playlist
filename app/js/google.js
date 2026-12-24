// Google, solo para lo que necesita la cuenta de la persona: guardar listas en YouTube y leer sus suscripciones.
// Estas peticiones van del navegador a Google, no por nuestro servidor. El permiso dura una hora y solo vive en memoria.
import { api } from "./api.js";
import { docs } from "./session.js";

const SCRIPT = "https://accounts.google.com/gsi/client", API = "https://www.googleapis.com/youtube/v3/", SCOPE = "https://www.googleapis.com/auth/youtube";
const NOT_LOADED = "No se ha podido cargar el acceso de Google. Revisa la conexión o el bloqueador de anuncios y prueba otra vez.";
const NO_CHANNEL = "Para guardar listas o traer suscripciones, esta cuenta necesita un canal de YouTube. Créalo en youtube.com/create_channel. Buscar y escuchar funciona sin él.";

const fail = (message, extra) => Object.assign(new Error(message), extra);
const sleep = ms => new Promise(done => setTimeout(done, ms));

/* ---------- Permiso ---------- */
let clientId = "", loading = null, token = "", expires = 0;

const loadScript = () => new Promise((done, no) => {
  if (window.google?.accounts?.oauth2) return done();
  const script = document.createElement("script");
  script.src = SCRIPT;
  script.onload = done;
  script.onerror = () => { script.remove(); no(fail(NOT_LOADED)) };
  document.head.append(script);
});

async function load(){
  const [config] = await Promise.all([api("/api/config"), loadScript()]);
  if (!config.googleClientId) throw fail("Falta configurar el acceso de Google en el servidor.");
  clientId = config.googleClientId;
}
// Se llama al abrir la pantalla: así, al pulsar, connect() puede abrir la ventana sin esperar a nada.
export function ready(){
  return loading ??= load().catch(e => { loading = null; throw e });
}

function refusal(error){
  if (error !== "access_denied") return `Google no ha dado acceso (${error}).`;
  return "Google no ha dado acceso (access_denied). Si no lo has cancelado, añade esta cuenta a los usuarios de prueba de tu proyecto de Google Cloud.";
}
function accept(reply){
  if (reply.error) throw fail(refusal(reply.error));
  if (!google.accounts.oauth2.hasGrantedAllScopes(reply, SCOPE)) throw fail("Falta el permiso para gestionar YouTube. Vuelve a conectar y marca la casilla.");
  token = reply.access_token;
  expires = Date.now() + (Number(reply.expires_in) - 60) * 1000;
}
const popupError = type => type === "popup_failed_to_open"
  ? "El navegador ha bloqueado la ventana de Google. Permite las ventanas emergentes y prueba otra vez."
  : "Se ha cerrado la ventana de Google sin conectar.";

// Hay que llamarla directamente en el clic, sin ningún await delante: si no, el navegador bloquea la ventana.
export function connect({ choose = false } = {}){
  if (!choose && token && Date.now() < expires) return Promise.resolve();
  return new Promise((done, no) => {
    if (!clientId || !window.google?.accounts?.oauth2) return no(fail(NOT_LOADED));
    google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE,
      callback: reply => { try { accept(reply); done() } catch (e){ no(e) } },
      error_callback: e => no(fail(popupError(e.type))),
    }).requestAccessToken({ prompt: choose ? "select_account" : "" });
  });
}

/* ---------- Peticiones ---------- */
const plain = html => new DOMParser().parseFromString(html, "text/html").documentElement.textContent;

function errorOf(status, error){
  const why = error?.errors?.[0]?.reason || "", text = error?.message || "";
  if (status === 401){ token = ""; return fail("La conexión con Google ha caducado. Pulsa el botón para seguir donde estabas.") }
  if (/quotaExceeded|dailyLimit/i.test(why) || status === 429 && /quota/i.test(text)) return fail("Has llegado al límite diario de YouTube. Vuelve mañana y pulsa el mismo botón.");
  if (why === "youtubeSignupRequired" || why === "channelNotFound") return fail(NO_CHANNEL, { noChannel: true, otherAccount: true });
  if (why === "accessNotConfigured") return fail("Falta activar la YouTube Data API v3 en tu proyecto de Google Cloud.");
  if (why === "insufficientPermissions"){ token = ""; return fail("Falta el permiso para gestionar YouTube. Vuelve a conectar.") }
  const temp = status >= 500 || status === 409 || status === 429 || /rateLimit/i.test(why);
  return fail(plain(text || "Error " + status), { status, why, temp });
}

async function call(path, params, body){
  if (!token) throw fail("Conecta con Google para seguir.");
  let r;
  try {
    r = await fetch(API + path + "?" + new URLSearchParams(params), {
      signal: AbortSignal.timeout(30_000),
      method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, ...(body && { "Content-Type": "application/json" }) },
      body: body && JSON.stringify(body),
    });
  } catch { throw fail("YouTube no responde. Revisa la conexión y prueba otra vez.", { temp: true }) }
  const reply = await r.json().catch(() => ({}));
  if (!r.ok) throw errorOf(r.status, reply.error);
  return reply;
}

/* ---------- Guardar una lista ---------- */
async function myChannel(){
  const channel = (await call("channels", { part: "snippet", mine: true })).items?.[0];
  if (!channel) throw fail(NO_CHANNEL, { noChannel: true, otherAccount: true });
  return channel.id;
}
// Se relee cada vez: mientras se guarda, la sincronización puede haber cambiado la lista.
function readList(id){
  const list = docs.get("list", id);
  if (!list) throw fail("Esta lista ya no existe.");
  return list;
}
const writeYoutube = (id, youtube) => docs.put("list", id, { ...readList(id), youtube });

// Los vídeos que van a YouTube: la versión elegida de cada fila que no esté apartada, sin repetir.
export function videosToSave(list){
  const chosen = list.items.filter(row => row.on !== false).map(row => row.options[row.sel]);
  return [...new Map(chosen.map(video => [video.id, video])).values()];
}

async function createPlaylist(id, channel, { name, privacy }){
  const title = (name || "").replace(/[<>]/g, "").trim() || readList(id).name; // YouTube no admite < ni > en los nombres
  const playlist = await call("playlists", { part: "snippet,status" }, { snippet: { title: title.slice(0, 150) }, status: { privacyStatus: privacy } });
  writeYoutube(id, { id: playlist.id, channel, added: [] });
}
async function checkPlaylist(id, channel){
  const { youtube } = readList(id);
  if (youtube.channel !== channel) throw fail("Esta playlist se empezó con otra cuenta. Cambia a esa cuenta para seguir.", { otherAccount: true });
  if ((await call("playlists", { part: "id", id: youtube.id })).items?.length) return;
  writeYoutube(id, null);
  throw fail("La playlist ya no existe en YouTube. Vuelve a guardar para crear otra.");
}

const inPlaylist = async (playlistId, videoId) => !!(await call("playlistItems", { part: "id", playlistId, videoId })).items?.length;

// Tras un fallo dudoso se comprueba antes de repetir, para no duplicar el vídeo.
async function addVideo(playlistId, videoId, doubtful){
  for (let n = 0; ; n++){
    try {
      if (doubtful && await inPlaylist(playlistId, videoId)) return;
      await call("playlistItems", { part: "snippet" }, { snippet: { playlistId, resourceId: { kind: "youtube#video", videoId } } });
      return;
    } catch (e){
      if (!e.temp || n >= 3) throw e;
      doubtful = true;
      await sleep(1000 * 2 ** n);
    }
  }
}

// Un vídeo que YouTube rechaza no detiene a los demás; lo que afecta a todos (red, cuota, permiso) sí.
const onlyThisVideo = e => e.status && !e.temp && e.why !== "playlistNotFound";
const rejection = e => e.why === "videoNotFound" ? "Ese vídeo no está disponible." : "No se ha podido añadir: " + e.message;

// resumed: en un intento anterior pudo añadirse un vídeo sin llegar a apuntarse (red cortada, web cerrada), así que se mira antes.
async function addVideos(id, resumed, tell){
  const videos = videosToSave(readList(id)), playlistId = readList(id).youtube.id, skipped = [];
  const todo = videos.filter(v => !readList(id).youtube.added.includes(v.id));
  let added = videos.length - todo.length;
  tell(added, videos.length);
  for (const video of todo){
    try {
      await addVideo(playlistId, video.id, resumed);
      const { youtube } = readList(id);
      writeYoutube(id, { ...youtube, added: [...youtube.added, video.id] });
      tell(++added, videos.length);
    } catch (e){
      if (e.why === "playlistNotFound") throw fail("La playlist ya no existe en YouTube. Vuelve a guardar para crear otra.");
      if (!onlyThisVideo(e)) throw e;
      skipped.push({ title: video.title, message: rejection(e) });
    }
  }
  return { url: playlistUrl(playlistId), added, total: videos.length, skipped };
}

export const playlistUrl = playlistId => "https://www.youtube.com/playlist?list=" + encodeURIComponent(playlistId);

async function save(id, options, tell){
  const channel = await myChannel(), resumed = !!readList(id).youtube;
  if (resumed) await checkPlaylist(id, channel); else await createPlaylist(id, channel, options);
  return addVideos(id, resumed, tell);
}

// Una sola copia en marcha por lista: si se cierra la hoja y se vuelve a pulsar, se sigue la que ya está, sin duplicar.
const jobs = new Map();
export const isSaving = id => jobs.has(id);
export function savePlaylist(id, options, onProgress = () => {}){
  const running = jobs.get(id);
  if (running){ running.listen(onProgress); return running.done }
  let listener = onProgress, last = null;
  const job = { listen(f){ listener = f; if (last) f(...last) } };
  jobs.set(id, job);
  job.done = save(id, options, (...progress) => { last = progress; listener(...progress) }).finally(() => jobs.delete(id));
  return job.done;
}

/* ---------- Suscripciones ---------- */
export async function subscriptions(onProgress = () => {}){
  const all = new Map();
  let pageToken = "";
  do {
    const page = await call("subscriptions", { part: "snippet", mine: true, maxResults: 50, order: "alphabetical", ...(pageToken && { pageToken }) });
    for (const { snippet } of page.items || []){
      const id = snippet.resourceId.channelId;
      all.set(id, { id, name: snippet.title, thumb: snippet.thumbnails?.default?.url || "" });
    }
    pageToken = page.nextPageToken;
    onProgress(all.size);
  } while (pageToken);
  return [...all.values()];
}
