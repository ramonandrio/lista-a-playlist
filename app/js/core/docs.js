// Los datos de la web son «documentos»: {kind, id, at, gone, data}. Viven en memoria, se guardan en el dispositivo
// y se sincronizan con el servidor. Regla única para los conflictos: gana el cambio más reciente (at).
// disk: {load(), save(doc, pending), clean(key), cursor(seq)}    send(method, path, body) → JSON del servidor
export function createDocs({ disk, send, now = Date.now, wait = 1500 }){
  const all = new Map(), pending = new Set(), listeners = new Set(), key = (kind, id) => kind + "/" + id;
  let since = 0, running = null, following = null, timer = 0;
  const emit = kinds => { for (const f of listeners) f(kinds) };
  const later = () => { clearTimeout(timer); timer = setTimeout(() => sync().catch(() => {}), wait); timer.unref?.() }; // sin conexión: se reintenta en el siguiente cambio o al volver a la web

  async function open(){
    const saved = await disk.load();
    for (const d of saved.docs) all.set(key(d.kind, d.id), d);
    for (const k of saved.pending) if (all.has(k)) pending.add(k);
    since = saved.since || 0;
  }
  function write(kind, id, gone, data){
    const k = key(kind, id), at = Math.max(now(), (all.get(k)?.at || 0) + 1), doc = { kind, id, at, gone, data };
    all.set(k, doc); pending.add(k); disk.save(doc, true); emit(new Set([kind])); later();
    return doc;
  }
  async function exchange(){
    while (pending.size){
      const keys = [...pending].slice(0, 50), docs = keys.map(k => all.get(k));
      await send("POST", "/api/sync", { docs });
      // Si algo cambió mientras se enviaba, sigue pendiente para la próxima vuelta.
      keys.forEach((k, i) => { if (all.get(k) === docs[i]){ pending.delete(k); disk.clean(k) } });
    }
    const touched = new Set();
    for (let more = true; more;){
      const r = await send("GET", "/api/sync?since=" + since);
      for (const d of r.docs){
        const k = key(d.kind, d.id), mine = all.get(k);
        if (mine && mine.at >= d.at) continue;
        all.set(k, d); pending.delete(k); disk.save(d, false); touched.add(d.kind);
      }
      since = r.seq; more = r.more; disk.cursor(since);
    }
    if (touched.size) emit(touched);
  }
  // Cuando termina, todo lo que estaba pendiente al llamarla ya está en el servidor: si había otra en marcha, espera y hace una más.
  function sync(){
    if (!running) return running = exchange().finally(() => { running = null });
    return pending.size ? following ??= running.catch(() => {}).then(() => { following = null; return sync() }) : running;
  }
  return {
    open, sync,
    put: (kind, id, data) => write(kind, id, false, data),
    remove: (kind, id) => write(kind, id, true, null),
    get: (kind, id) => { const d = all.get(key(kind, id)); return d && !d.gone ? d.data : null },
    list: kind => [...all.values()].filter(d => d.kind === kind && !d.gone).sort((a, b) => b.at - a.at),
    subscribe: f => { listeners.add(f); return () => listeners.delete(f) },
    pendingCount: () => pending.size,
  };
}
