// Guardado en el dispositivo con IndexedDB, para docs.js. Si el navegador no lo permite (modo privado), funciona solo en memoria.
const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) });
export async function openDisk(name = "emisora"){
  let base;
  try {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("docs"); r.result.createObjectStore("pending"); r.result.createObjectStore("meta") };
    base = await ask(r);
  } catch { return { load: async () => ({ docs: [], pending: [], since: 0 }), save(){}, clean(){}, cursor(){}, wipe: async () => {} } }
  const store = (n, mode = "readwrite") => base.transaction(n, mode).objectStore(n), quiet = r => { r.onerror = e => e.preventDefault() };
  return {
    load: async () => ({ docs: await ask(store("docs", "readonly").getAll()), pending: await ask(store("pending", "readonly").getAllKeys()), since: await ask(store("meta", "readonly").get("since")) || 0 }),
    save(doc, pending){ const k = doc.kind + "/" + doc.id; quiet(store("docs").put(doc, k)); quiet(pending ? store("pending").put(1, k) : store("pending").delete(k)) },
    clean(k){ quiet(store("pending").delete(k)) },
    cursor(seq){ quiet(store("meta").put(seq, "since")) },
    wipe: () => Promise.all(["docs", "pending", "meta"].map(n => ask(store(n).clear()))),
  };
}
