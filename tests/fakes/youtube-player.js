// Sustituye a https://www.youtube.com/iframe_api en las pruebas. Reproduce «vídeos» al instante y sin red.
// - Un id que empiece por "bad" da el error 150 (no se puede reproducir fuera de YouTube).
// - window.__yt.loop(): como los shorts de verdad, llega al final y vuelve a empezar sin avisar de que ha acabado.
// - window.__yt.end() termina el vídeo actual; window.__yt.at(segundos) lo adelanta; window.__yt.log guarda lo que ha sonado.
export const fakePlayer = `(() => {
  const S = {UNSTARTED:-1, ENDED:0, PLAYING:1, PAUSED:2, BUFFERING:3, CUED:5}, y = window.__yt = {log:[], player:null};
  class Player {
    constructor(el, o){
      this.o = o; this.t = 0; this.rate = 1; this.state = -1; y.player = this;
      const f = document.createElement("iframe"); f.id = typeof el === "string" ? el : el.id; f.title = "YouTube"; (typeof el === "string" ? document.getElementById(el) : el).replaceWith(f); this.f = f;
      setTimeout(() => { o.events?.onReady?.({target:this}); if (o.playerVars?.autoplay && o.videoId) this.loadVideoById(o.videoId) }, 10);
    }
    set(s){ this.state = s; this.o.events?.onStateChange?.({data:s, target:this}) }
    loadVideoById(id){ this.id = typeof id === "object" ? id.videoId : id; this.t = 0; this.set(-1);
      const mine = this.id; setTimeout(() => { if (this.id !== mine) return; if (mine.startsWith("bad")) this.o.events?.onError?.({data:150, target:this}); else { y.log.push(mine); this.set(1) } }, 20) }
    playVideo(){ this.set(1) } pauseVideo(){ this.set(2) } stopVideo(){ this.set(5) } seekTo(t){ this.t = t }
    getPlayerState(){ return this.state } getCurrentTime(){ return this.t } getDuration(){ return 60 } getVideoData(){ return {video_id:this.id} }
    getPlaybackRate(){ return this.rate } setPlaybackRate(r){ this.rate = r; this.o.events?.onPlaybackRateChange?.({data:r, target:this}) }
    loadModule(){} unloadModule(){} getOption(m, k){ return k === "tracklist" ? [{languageCode:"en"}] : null } setOption(){}
    getIframe(){ return this.f } destroy(){ this.f.remove() }
  }
  y.loop = () => { y.player.t = 59; setTimeout(() => { y.player.t = .1 }, 500) }; /* el reloj de verdad avanza seguido: se le ve cerca del final antes de volver a empezar */ y.end = () => { y.player.t = 60; y.player.set(0) }; y.at = t => { y.player.t = t };
  window.YT = {Player, PlayerState:S, loaded:1}; setTimeout(() => window.onYouTubeIframeAPIReady?.(), 0);
})();`;
