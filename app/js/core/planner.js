// Convierte una petición en una lista. Sin pantalla ni claves: recibe ask (modelo) y yt (YouTube) ya preparados,
// así que lo usan igual la web y el informativo automático.
import { PICK, PLAN, PLAN_WITH_SOURCES, RANK, SOURCES_RULE, SYSTEM } from "./prompts.js";
import { findSong, searchShorts } from "./youtube.js";
import { langText, tasteText } from "./taste.js";
import { AIError } from "./reply.js";

const strings = (x, n) => [...new Set((Array.isArray(x) ? x : []).map(t => String(t).trim().slice(0, 100)).filter(Boolean))].slice(0, n);
/* ctx: {taste: [], note, langs, model, minutes (del dial, 0 = sin límite), now, fresh, plan, skip}
   plan (habituales): lo que devolvió makePlan otra vez; así no se gasta en pensarlo. skip: vídeos que ya salieron.
   fresh (etapa 2): vídeos nuevos de los canales que sigue; sin él, todo funciona como en la etapa 1. */
export async function makePlan(ask, text, ctx){
  const dial = ctx.minutes ? `\n\nDuration chosen on the page: ${ctx.minutes} minutes. If the request itself gives another duration, use that one.` : "";
  const { data: p } = await ask({ model: ctx.model, system: SYSTEM + (ctx.fresh ? SOURCES_RULE : ""), name: "plan", schema: ctx.fresh ? PLAN_WITH_SOURCES : PLAN, text: "Request: " + text + dial + langText(ctx.langs) + tasteText(ctx.taste, ctx.note) });
  const queries = strings(p?.searches, 3).map(q => q.replace(/#shorts/gi, "").trim()).filter(Boolean); // no todos los modelos respetan el formato
  const sources = ctx.fresh?.length ? (["mix", "only", "no"].includes(p?.sources) ? p.sources : "mix") : "no";
  if (!["songs", "shorts", "none"].includes(p?.kind) || (p.kind === "shorts" && !queries.length && sources !== "only")) throw new AIError("format", "El modelo no ha devuelto una lista válida. Prueba otra vez o elige otro en Ajustes.");
  return { kind: p.kind, name: String(p.name || "Mi lista").slice(0, 150), minutes: Math.min(600, Math.max(0, Number(p.minutes) || ctx.minutes || 0)), message: String(p.message || ""), sources,
    songs: (Array.isArray(p.songs) ? p.songs : []).filter(x => x?.artist && x?.title).slice(0, 50),
    want: { queries, order: ["relevance", "viewCount", "date"].includes(p.order) ? p.order : "relevance", days: Math.min(3650, Math.max(0, Math.round(Number(p.days)) || 0)), lang: /^[a-z]{2}$/.test(p.language) ? p.language : "", channels: strings(p.channels, 5) } };
}
// Ordena candidatos según la petición y los gustos. Si el modelo falla, ordena por canales y devuelve un aviso.
export async function rank(ask, options, request, ctx){
  let keep = [], warn = "";
  if (options.length > 1){
    const list = options.map((o, i) => `${i + 1}. ${o.title.slice(0, 140)} | ${o.channel} | ${o.date.slice(0, 10)} | ${o.views} views | ${o.sec}s`).join("\n");
    try {
      const { data } = await ask({ model: ctx.model, system: RANK, name: "pick", schema: PICK, text: `Today is ${new Date(ctx.now ?? Date.now()).toISOString().slice(0, 10)}.\n\nRequest: ${request}\n\nCandidates:\n${list}${langText(ctx.langs)}${tasteText(ctx.taste, ctx.note)}` });
      keep = [...new Set(Array.isArray(data?.keep) ? data.keep : [])].map(n => options[n - 1]).filter(Boolean);
    } catch (e){ if (e.name === "AbortError") throw e; warn = "No he podido afinar la lista con el modelo. " + e.message }
  }
  if (!keep.length){
    const score = o => ctx.taste.filter(x => x.short && x.c === o.channel).reduce((n, x) => n + x.v, 0);
    keep = options.filter(o => score(o) > -2).sort((a, b) => score(b) - score(a)); if (!keep.length) keep = options;
  }
  return { keep, drop: options.filter(o => !keep.includes(o)), warn };
}
// Añadir el siguiente compensa si deja la lista más cerca de la duración pedida.
export const fits = (total, sec, goal) => !goal || Math.abs(total + sec - goal) < Math.abs(total - goal);
const item = (q, options, sel = 0, on = true) => ({ q, options, sel, on });

/* on(paso, datos): "step" con un texto para la pantalla; "item" con cada elemento que ya se puede reproducir.
   Devuelve {name, kind, items, dropped, want, more, minutes, warn}. signal permite parar. */
export async function buildList({ ask, yt }, request, ctx, on = () => {}, signal){
  const check = () => { if (signal?.aborted) throw new DOMException("Parado", "AbortError") };
  if (!ctx.plan) on("step", "Pensando la lista…");
  const plan = ctx.plan || await makePlan(ask, request, ctx), goal = plan.minutes * 60; check();
  if (plan.kind === "none") throw new AIError("none", plan.message || "Solo puedo preparar listas de canciones o de shorts.");
  if (plan.kind === "songs"){
    const items = [], used = new Set(); let total = 0;
    for (const s of plan.songs){
      check(); on("step", `Buscando canciones: ${items.length} encontradas`);
      const q = s.artist + " - " + s.title, { options, sel } = await findSong(yt, q), o = options[sel];
      if (!o || used.has(o.id)) continue;
      if (!fits(total, o.sec, goal)){ if (total >= goal * .95) break; continue } // cada canción gasta una búsqueda: se para en cuanto hay bastante
      used.add(o.id); total += o.sec; items.push(item(q, options, sel)); on("item", items.at(-1));
    }
    if (!items.length) throw new AIError("empty", "No he encontrado esas canciones en YouTube. Prueba a pedirlo de otra forma.");
    return { name: plan.name, kind: "songs", items, dropped: [], want: null, more: null, minutes: plan.minutes, warn: "" };
  }
  const seen = new Set([...ctx.taste.filter(x => x.short).map(x => x.id), ...(ctx.skip || [])]); // no se repite lo que ya ha visto, saltado o valorado
  let more = null, keep = [], dropped = [], warn = "", total = 0;
  for (let n = 0; n < 4 && (n === 0 || (more && (goal ? total < goal * .95 : !keep.length))); n++){ // como mucho 3 búsquedas extra
    check(); on("step", n ? "Buscando algunos más…" : "Buscando vídeos…");
    const r = plan.sources === "only" ? { options: [], state: null } : await searchShorts(yt, plan.want, more, { skip: seen, now: ctx.now });
    if (n === 0 && plan.sources !== "no"){ // primero lo de sus canales: no gasta búsquedas
      const since = plan.want.days ? new Date((ctx.now ?? Date.now()) - plan.want.days * 864e5).toISOString() : "";
      r.options = [...ctx.fresh.filter(o => !seen.has(o.id) && o.date >= since), ...r.options].filter((o, i, all) => all.findIndex(x => x.id === o.id) === i).slice(0, 120);
    }
    more = r.state; r.options.forEach(o => seen.add(o.id));
    if (!r.options.length) continue;
    check(); on("step", "Eligiendo los que más encajan contigo…");
    const chosen = await rank(ask, r.options, request, ctx); warn ||= chosen.warn; keep.push(...chosen.keep); dropped.push(...chosen.drop); total = keep.reduce((t, o) => t + o.sec, 0);
  }
  if (goal){ let t = 0; const cut = []; for (const o of keep){ if (!fits(t, o.sec, goal)) break; t += o.sec; cut.push(o) } if (keep.length) keep = cut.length ? cut : keep.slice(0, 1) }
  if (!keep.length) throw new AIError("empty", "No he encontrado vídeos nuevos de eso. Prueba con otras palabras.");
  return { name: plan.name, kind: "shorts", items: keep.map(o => item(o.title, [o])), dropped: dropped.map(o => item(o.title, [o], 0, false)), want: plan.want, sources: plan.sources, more, minutes: plan.minutes, warn };
}
