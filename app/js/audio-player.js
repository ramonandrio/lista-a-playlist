// Reproductor de audios propios: resúmenes y programas. Funciona con el móvil bloqueado porque no es un vídeo de YouTube.
// Misma lógica que la web anterior, ya probada en un iPhone.
const SILENCE = (() => { // un segundo de silencio en WAV
  const n = 8000, b = new DataView(new ArrayBuffer(44 + n)), t = (at, x) => [...x].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  t(0, "RIFF"); b.setUint32(4, 36 + n, true); t(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); t(36, "data"); b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  return () => URL.createObjectURL(new Blob([b.buffer], { type: "audio/wav" }));
})();

/* audio: el único <audio> de la página, siempre el mismo elemento.
   queue(): episodios en orden, siempre al día. Cada uno: {key, title, artist, album, thumb, load, chapters}
     load() → Promise<{src: Blob o dirección, info}>. Si falla, el error puede llevar fatal: true (sin saldo): entonces no se prueba con los demás.
     chapters (programas): [{start}] en segundos. Con ellos, siguiente y anterior se mueven por capítulos.
   settings(): {rate}
   on(evento, datos): "play" {key} empieza a prepararse · "ready" {key, info} ya suena · "blocked" {} hay que tocar el play · "state" {playing} · "error" {key, message, moving} · "done" {key} · "skip" {key, seen} · "end" {} · "time" {at, length} · "rate" {rate} */
export function createAudioPlayer({ audio, queue, settings, on }){
  const jobs = new Map(); let key = null, url = "", live = false, held = false, fails = 0, timer = 0, turn = null; // held: ha pulsado pausa mientras se preparaba
  const at = () => queue().findIndex(e => e.key === key), now = () => queue()[at()];
  const load = e => { // lo que se prepara por adelantado no se pide dos veces
    if (!jobs.has(e.key)){ const j = Promise.resolve().then(e.load); jobs.set(e.key, j); j.catch(() => { if (jobs.get(e.key) === j) jobs.delete(e.key) }) }
    return jobs.get(e.key);
  };
  const free = () => { if (url.startsWith("blob:")) URL.revokeObjectURL(url); url = ""; live = false };
  const setSource = src => { free(); url = typeof src === "string" ? src : URL.createObjectURL(src); audio.src = url };
  // Dos por delante: con el móvil bloqueado, el siguiente tiene que estar listo al acabar el actual.
  async function ahead(mine){
    for (let k = 1; k <= 2; k++){ const e = queue()[at() + k]; if (!e || !mine()) return; try { await load(e) } catch (x){ if (x.fatal) return } }
  }
  // La primera vez tiene que llamarse desde un clic: así el móvil deja que suene cuando esté listo, unos segundos después.
  async function play(k, { from = 0 } = {}){
    const list = queue(), i = list.findIndex(e => e.key === k), e = list[i]; if (!e) return;
    clearTimeout(timer); key = k; held = false; const me = turn = {}, mine = () => turn === me;
    // Mientras se prepara suena silencio, para que el móvil no dé el audio por terminado.
    setSource(SILENCE()); audio.loop = true; audio.play().catch(() => {}); lockScreen(e); on("play", { key: k });
    try {
      const { src, info } = await load(e); if (!mine()) return;
      fails = 0; setSource(src); audio.loop = false; live = true; audio.defaultPlaybackRate = audio.playbackRate = settings().rate;
      if (from) audio.addEventListener("loadedmetadata", () => { if (mine()) audio.currentTime = from }, { once: true });
      on("ready", { key: k, info }); if (held) on("state", { playing: false }); else audio.play().catch(() => { if (mine()) on("blocked", {}) }); ahead(mine);
    } catch (x){
      if (!mine()) return;
      const moving = !x.fatal && ++fails < 3 && i < list.length - 1;
      on("error", { key: k, message: x.message, moving });
      if (moving) timer = setTimeout(() => { if (mine()) step(1) }, 1500); else audio.pause();
    }
  }
  function step(d){ const e = queue()[at() + d]; if (e) play(e.key); return !!e }
  const seen = () => live && audio.duration > 0 && audio.currentTime > 1 ? audio.currentTime / audio.duration : 0;
  function chapter(d){ // devuelve si se ha movido dentro del mismo audio
    const c = live && now()?.chapters; if (!c?.length) return false;
    const n = c.findLastIndex(x => x.start <= audio.currentTime + .3), to = d < 0 && audio.currentTime - c[n].start > 4 ? n : n + d;
    if (!c[to]) return d < 0; audio.currentTime = c[to].start; return true;
  }
  const next = () => { if (chapter(1)) return; if (seen()) on("skip", { key, seen: seen() }); fails = 0; step(1) };
  const prev = () => { if (chapter(-1)) return; fails = 0; step(-1) };
  const jump = s => { if (live) audio.currentTime = Math.min(audio.duration || 0, Math.max(0, audio.currentTime + s)) };
  function lockScreen(e){
    const m = navigator.mediaSession; if (!m || !window.MediaMetadata) return;
    m.metadata = new MediaMetadata({ title: e.title, artist: e.artist || "", album: e.album || "", artwork: e.thumb ? [{ src: e.thumb }] : [] });
    const set = (a, f) => { try { m.setActionHandler(a, f) } catch {} }, many = queue().length > 1 || e.chapters?.length > 1;
    set("play", () => audio.play()); set("pause", () => audio.pause());
    // El iPhone enseña o los saltos de segundos o anterior y siguiente, no las dos cosas.
    set("nexttrack", many ? next : null); set("previoustrack", many ? prev : null); set("seekbackward", many ? null : () => jump(-15)); set("seekforward", many ? null : () => jump(15));
  }
  audio.addEventListener("ended", () => { if (!key || !live) return; on("done", { key }); if (!step(1)){ on("state", { playing: false }); on("end", {}) } });
  audio.addEventListener("play", () => { if (live) on("state", { playing: true }) });
  audio.addEventListener("pause", () => { if (live && !audio.ended) on("state", { playing: false }) });
  audio.addEventListener("timeupdate", () => { if (live) on("time", { at: audio.currentTime, length: audio.duration || 0 }) });
  audio.addEventListener("ratechange", () => { if (live && audio.playbackRate !== settings().rate) on("rate", { rate: audio.playbackRate }) });
  // Se ha preparado bien pero el archivo no llega: ha caducado o no hay conexión.
  audio.addEventListener("error", () => { if (!live || !key) return; live = false; on("error", { key, message: "No se ha podido cargar el audio. Puede que haya caducado.", moving: false }) });
  // Pausar o seguir antes de que esté listo. Al seguir hay que llamar a play() dentro del clic, para que el móvil deje que suene después.
  function hold(yes){ if (!key) return; held = yes; if (yes) audio.pause(); else audio.play().catch(() => {}); on("state", { playing: !yes, waiting: !yes }) }
  return {
    play, next, prev, jump,
    // Llamar en el clic que pide algo que tardará en estar listo: deja el audio «desbloqueado» para que luego arranque solo en el iPhone.
    prime(){ if (!key){ setSource(SILENCE()); audio.loop = true; audio.play().catch(() => {}) } },
    unprime(){ if (!key){ audio.pause(); audio.loop = false; free(); audio.removeAttribute("src") } },
    seek(s){ if (live) audio.currentTime = s },
    toggle(){ if (!live) hold(!held); else audio.paused ? audio.play().catch(() => on("blocked", {})) : audio.pause() },
    pause(){ if (live) audio.pause(); else hold(true) },
    retry(){ if (key){ fails = 0; play(key) } },
    prepare(){ const me = turn; if (live) ahead(() => turn === me) }, // ha cambiado el orden: tener listos los dos siguientes
    refresh(){ if (live) audio.defaultPlaybackRate = audio.playbackRate = settings().rate },
    close(){ clearTimeout(timer); turn = null; key = null; jobs.clear(); audio.pause(); audio.loop = false; free(); audio.removeAttribute("src"); audio.load(); if (navigator.mediaSession) navigator.mediaSession.metadata = null },
    get key(){ return key },
  };
}
