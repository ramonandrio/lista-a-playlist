// Base de datos (D1): documentos sincronizados, contadores y caché.
// Las tablas se crean solas la primera vez: así no hace falta usar la terminal al publicar.
const TABLES = [
  "CREATE TABLE IF NOT EXISTS docs(kind TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0, json TEXT, seq INTEGER NOT NULL, PRIMARY KEY(kind, id))",
  "CREATE INDEX IF NOT EXISTS docs_seq ON docs(seq)",
  "CREATE TABLE IF NOT EXISTS counters(day TEXT NOT NULL, name TEXT NOT NULL, n REAL NOT NULL DEFAULT 0, PRIMARY KEY(day, name))",
  "CREATE TABLE IF NOT EXISTS cache(key TEXT PRIMARY KEY, until INTEGER NOT NULL, json TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS checked(id TEXT PRIMARY KEY, at INTEGER NOT NULL)", // etapa 2: cuándo se miró cada canal
  "CREATE TABLE IF NOT EXISTS fresh(id TEXT PRIMARY KEY, at INTEGER NOT NULL, json TEXT NOT NULL)", // etapa 2: vídeos nuevos de los canales
];
const ready = new WeakMap();
export function db(env){
  if (!ready.has(env.DB)) ready.set(env.DB, env.DB.batch(TABLES.map(t => env.DB.prepare(t))).catch(e => { ready.delete(env.DB); throw e }));
  return ready.get(env.DB).then(() => env.DB);
}

/* Documentos. Gana siempre el cambio más reciente (at, en milisegundos). seq crece con cada cambio guardado:
   cada dispositivo pide «lo que haya cambiado desde mi último seq». */
export const KINDS = ["list", "play", "taste", "pref", "request", "source", "program", "schedule", "cost"]; // play: por dónde vas en cada lista o programa
const UPSERT = `INSERT INTO docs(kind, id, at, gone, json, seq) VALUES(?1, ?2, ?3, ?4, ?5, (SELECT COALESCE(MAX(seq), 0) + 1 FROM docs))
  ON CONFLICT(kind, id) DO UPDATE SET at = excluded.at, gone = excluded.gone, json = excluded.json, seq = excluded.seq WHERE excluded.at > docs.at`;
const row = d => ({ kind: d.kind, id: d.id, at: d.at, gone: !!d.gone, data: d.json ? JSON.parse(d.json) : null });

export async function putDocs(env, docs){
  const good = docs.filter(d => KINDS.includes(d.kind) && typeof d.id === "string" && d.id && d.id.length <= 120 && Number.isFinite(d.at));
  // D1 no admite filas de más de 2 MB; una lista normal ocupa menos de 100 kB.
  const rows = good.map(d => [d.kind, d.id, Math.round(d.at), d.gone ? 1 : 0, d.gone ? null : JSON.stringify(d.data)]).filter(r => !r[4] || r[4].length < 1_000_000);
  if (rows.length){ const base = await db(env); await base.batch(rows.map(r => base.prepare(UPSERT).bind(...r))) }
  return rows.length;
}
export async function docsSince(env, since = 0, limit = 300){
  const { results } = await (await db(env)).prepare("SELECT * FROM docs WHERE seq > ?1 ORDER BY seq LIMIT ?2").bind(since, limit + 1).all();
  const page = results.slice(0, limit);
  return { docs: page.map(row), seq: page.at(-1)?.seq ?? since, more: results.length > limit };
}
export async function getDoc(env, kind, id){
  const d = await (await db(env)).prepare("SELECT * FROM docs WHERE kind = ?1 AND id = ?2 AND gone = 0").bind(kind, id).first();
  return d ? row(d) : null;
}
export async function listDocs(env, kind){
  const { results } = await (await db(env)).prepare("SELECT * FROM docs WHERE kind = ?1 AND gone = 0 ORDER BY at DESC").bind(kind).all();
  return results.map(row);
}

/* Contadores por día: búsquedas de YouTube, etc. */
export async function bump(env, day, name, by = 1){
  const r = await (await db(env)).prepare("INSERT INTO counters(day, name, n) VALUES(?1, ?2, ?3) ON CONFLICT(day, name) DO UPDATE SET n = n + excluded.n RETURNING n").bind(day, name, by).first();
  return r.n;
}
export async function count(env, day, name){
  return (await (await db(env)).prepare("SELECT n FROM counters WHERE day = ?1 AND name = ?2").bind(day, name).first())?.n ?? 0;
}

/* Caché con caducidad. YouTube no permite guardar sus datos más de 30 días. */
export async function cached(env, key, days, make){
  const base = await db(env), now = Date.now();
  const hit = await base.prepare("SELECT json FROM cache WHERE key = ?1 AND until > ?2").bind(key, now).first();
  if (hit) return { value: JSON.parse(hit.json), hit: true };
  const value = await make();
  await base.prepare("INSERT INTO cache(key, until, json) VALUES(?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET until = excluded.until, json = excluded.json")
    .bind(key, now + Math.min(days, 29) * 864e5, JSON.stringify(value)).run();
  return { value, hit: false };
}
export async function sweep(env){
  const base = await db(env), now = Date.now();
  await base.batch([
    base.prepare("DELETE FROM cache WHERE until < ?1").bind(now),
    base.prepare("DELETE FROM counters WHERE day < ?1").bind(new Date(now - 120 * 864e5).toISOString().slice(0, 10)),
    base.prepare("DELETE FROM docs WHERE gone = 1 AND at < ?1").bind(now - 60 * 864e5),
  ]);
}
