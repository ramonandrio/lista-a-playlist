// Una base de datos D1 de mentira sobre el SQLite que trae Node: ejecuta el SQL de verdad.
import { DatabaseSync } from "node:sqlite";
export function fakeD1(){
  const base = new DatabaseSync(":memory:");
  const make = (sql, args = []) => ({
    bind: (...a) => make(sql, a),
    first: async col => { const r = base.prepare(sql).get(...args); return r ? (col ? r[col] : { ...r }) : null },
    all: async () => ({ results: base.prepare(sql).all(...args).map(r => ({ ...r })) }),
    run: async () => ({ meta: { changes: Number(base.prepare(sql).run(...args).changes) } }),
  });
  return {
    prepare: sql => make(sql),
    async batch(list){ base.exec("BEGIN"); try { const out = []; for (const s of list) out.push(await s.run()); base.exec("COMMIT"); return out } catch (e){ base.exec("ROLLBACK"); throw e } },
  };
}
export function fakeKV(){
  const m = new Map(), bytes = async v => v instanceof ReadableStream ? new Uint8Array(await new Response(v).arrayBuffer()) : v;
  return {
    put: async (k, v, o = {}) => { m.set(k, { v: await bytes(v), metadata: o.metadata ?? null }) },
    get: async (k, type) => { const e = m.get(k); if (!e) return null; const t = type?.type || type; return t === "json" ? JSON.parse(e.v) : t === "arrayBuffer" ? new Uint8Array(e.v).buffer : e.v },
    getWithMetadata: async (k, type) => { const e = m.get(k); return e ? { value: (type?.type || type) === "arrayBuffer" ? new Uint8Array(e.v).buffer : e.v, metadata: e.metadata } : { value: null, metadata: null } },
    delete: async k => { m.delete(k) },
    list: async ({ prefix = "" } = {}) => ({ keys: [...m].filter(([k]) => k.startsWith(prefix)).map(([name, e]) => ({ name, metadata: e.metadata })), list_complete: true }),
  };
}
