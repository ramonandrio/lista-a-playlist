// Reproductor de YouTube. Misma lógica que la web anterior, ya probada en un iPhone: no simplificar los reintentos ni los avisos.
let loading = null;
const loadYT = () => loading ??= new Promise((ok, no) => {
  window.onYouTubeIframeAPIReady = ok;
  const s = Object.assign(document.createElement("script"), { src: "https://www.youtube.com/iframe_api" });
  s.onerror = () => { loading = null; s.remove(); no(new Error("No se ha podido cargar el reproductor de YouTube. Revisa la conexión o el bloqueador de anuncios.")) };
  document.head.append(s);
});
// Lista temporal en YouTube, sin guardar nada ni necesitar canal: es la forma de seguir con el móvil bloqueado (con Premium).
export const openInYouTube = ids => "https://www.youtube.com/watch_videos?video_ids=" + ids.slice(0, 50).join(",");

/* slot: elemento vacío que YouTube sustituye por el vídeo. Tiene que estar SIEMPRE en el mismo sitio de la página: si se mueve o se vuelve a crear, el vídeo se corta.
   queue(): [{key, id}] con lo que hay que reproducir, siempre al día; el que suena debe seguir en la lista aunque se aparte.
   settings(): {rate, subs}. La velocidad y si se quieren subtítulos en español.
   on(evento, datos): "play" {key} empieza otro · "state" {playing} · "note" {text} · "done" {key} visto entero · "skip" {key, seen} saltado, seen de 0 a 1 · "end" se acabó la lista · "back" {} se había parado al bloquear el móvil o salir de la web, y ya sigue · "rate" {rate} cambiada en el menú de YouTube */
export function createVideoPlayer({ slot, queue, settings, on }){
  let yt = null, ready = false, key = null, id = "", errors = 0, nudge = 0, rated = "", subbed = "", subTimer = 0, lock = null, wantLock = false, resume = false, stopped = false; // stopped: la ha parado la persona

  // Mientras suena, la pantalla no se apaga sola: YouTube se para si el móvil se bloquea.
  async function awake(yes){
    wantLock = yes;
    if (!yes){ lock?.release().catch(() => {}); lock = null; return }
    if (lock || document.hidden || !navigator.wakeLock) return;
    try {
      const l = await navigator.wakeLock.request("screen");
      if (!wantLock || lock) return l.release();
      lock = l; l.addEventListener("release", () => { if (lock === l) lock = null });
    } catch {} // sin batería o sin permiso: se sigue reproduciendo igual
  }
  // Algunos móviles no arrancan solos el vídeo siguiente: se insiste una vez y, si no, se avisa.
  function watch(){
    clearTimeout(nudge); const k = key, v = id, stuck = () => key === k && id === v && ready && !document.hidden && [-1, 5].includes(yt.getPlayerState());
    nudge = setTimeout(() => { if (!stuck()) return; yt.playVideo(); nudge = setTimeout(() => { if (stuck()) on("note", { text: "Toca el play del vídeo para seguir." }) }, 3000) }, 3000);
  }
  // Se aplica en cada vídeo, porque YouTube puede volver a 1×.
  function applyRate(){ const r = settings().rate; if (yt.getPlaybackRate() !== r) yt.setPlaybackRate(r); rated = id }
  // Subtítulos en español: los del vídeo si existen y, si no, traducidos por YouTube.
  // YouTube no documenta estas opciones: si dejan de funcionar, el vídeo sigue sin subtítulos.
  function applySubs(tries = 8){
    clearTimeout(subTimer); const v = id;
    if (!ready || subbed === v) return;
    try {
      if (!settings().subs){ yt.unloadModule("captions"); subbed = v; return }
      yt.loadModule("captions");
      const list = yt.getOption("captions", "tracklist") || [];
      if (list.length && yt.getVideoData().video_id === v){
        const own = list.find(t => /^es/.test(t.languageCode)), from = own || list.find(t => /^en/.test(t.languageCode)) || list[0];
        yt.setOption("captions", "track", own ? { languageCode: own.languageCode } : { languageCode: from.languageCode, translationLanguage: { languageCode: "es", languageName: "Español" } });
        subbed = v; return;
      }
    } catch {}
    if (tries) subTimer = setTimeout(() => { if (id === v) applySubs(tries - 1) }, 700);
  }
  document.addEventListener("visibilitychange", () => {
    if (!ready || !key) return;
    if (document.hidden){ resume = !stopped && [1, 3].includes(yt.getPlayerState()); return }
    if (wantLock) awake(true);
    if (!resume) return; resume = false;
    // Sigue donde estaba al volver. Se mira dos veces porque el aviso de que se había parado puede llegar un poco después.
    const v = id, go = () => { if (id !== v || !key || stopped || document.hidden || yt.getPlayerState() !== 2) return false; yt.playVideo(); on("back", {}); return true };
    if (!go()) setTimeout(go, 700);
  });
  // YouTube repite los shorts en bucle y entonces no avisa de que han acabado: se mira el reloj, y al llegar al final (o al verlo volver a empezar) se pasa al siguiente.
  let clock = 0, last = 0, closed = "";
  function finish(){ if (closed === key) return; closed = key; on("done", { key }); step(1) }
  function watchEnd(){
    clearInterval(clock); last = 0;
    clock = setInterval(() => {
      if (!ready || !key || closed === key || yt.getPlayerState() !== 1) return;
      const t = yt.getCurrentTime(), d = yt.getDuration();
      if (d > 1 && (t >= d - .3 || (last >= d - 1.5 && t < 1))) return finish();
      last = t;
    }, 200);
  }
  const events = {
    onReady(){ ready = true; if (!key) yt.stopVideo(); else { if (id !== events.first) yt.loadVideoById(id); watch() } },
    onStateChange({ data }){
      if (!key) return;
      if (data === 1){ errors = 0; stopped = false; clearTimeout(nudge); on("state", { playing: true }); awake(true); if (rated !== id) applyRate(); applySubs() }
      if (data === 2){ on("state", { playing: false }); if (!document.hidden) awake(false) }
      if (data === 0) finish();
    },
    onPlaybackRateChange({ data }){ if (rated === id && data !== settings().rate) on("rate", { rate: data }) },
    onError({ data }){
      if (data === 153) return on("note", { text: "YouTube no permite reproducir desde esta dirección." });
      clearTimeout(nudge); const k = key, last = ++errors >= queue().length;
      on("note", { text: "Este vídeo no se puede reproducir fuera de YouTube." + (last ? "" : " Paso al siguiente.") });
      if (!last) setTimeout(() => { if (key === k) step(1) }, 2000);
    },
  };
  // La primera vez tiene que llamarse desde un clic: si no, el móvil no deja que suene.
  function play(k){
    const cur = queue().find(x => x.key === k); if (!cur) return;
    key = k; id = cur.id; rated = subbed = ""; stopped = false; closed = ""; watchEnd(); on("play", { key: k });
    loadYT().then(() => {
      if (key !== k) return;
      if (yt){ if (ready){ yt.loadVideoById(id); watch() } return }
      events.first = id;
      yt = new YT.Player(slot, { width: "100%", height: "100%", videoId: id, playerVars: { autoplay: 1, playsinline: 1, rel: 0, hl: "es", cc_lang_pref: "es", origin: location.origin }, events });
    }).catch(e => on("note", { text: e.message }));
  }
  function step(d){
    const q = queue(), n = q[q.findIndex(x => x.key === key) + d];
    if (n) play(n.key); else if (d > 0){ awake(false); on("state", { playing: false }); on("end", {}) }
  }
  return {
    play,
    next(){ if (ready && yt.getDuration() > 0 && yt.getCurrentTime() > 1) on("skip", { key, seen: yt.getCurrentTime() / yt.getDuration() }); errors = 0; step(1) },
    prev(){ errors = 0; step(-1) },
    toggle(){ if (!ready) return; stopped = yt.getPlayerState() === 1; if (stopped) yt.pauseVideo(); else yt.playVideo() },
    pause(){ stopped = true; if (ready) yt.pauseVideo() },
    refresh(){ if (ready && key){ applyRate(); subbed = ""; applySubs() } }, // tras cambiar la velocidad o los subtítulos
    close(){ clearInterval(clock); clearTimeout(nudge); clearTimeout(subTimer); awake(false); key = null; if (ready) yt.stopVideo() },
    get key(){ return key },
  };
}
