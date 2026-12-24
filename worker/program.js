// Etapa 2. Prepara un programa en el servidor, paso a paso: ver los vídeos, escaleta, contraste, guion, voces y montaje.
// Cada step.do queda guardado: si algo falla, se sigue desde ahí y no se paga dos veces. No depende de que el móvil siga encendido.
import { AIError } from "../app/js/core/reply.js";
import { DEFAULT_MODEL } from "../app/js/core/prompts.js";
import { tasteText } from "../app/js/core/taste.js";
import { chunk, words } from "../app/js/core/text.js";
import { cached, getDoc, listDocs, putDocs } from "./store.js";
import { buildList } from "../app/js/core/planner.js";
import { freshVideos } from "./sources.js";
import { ytFor } from "./youtube.js";
import { ask, speak, VOICES } from "./openrouter.js";
import { sawVideo, watch } from "./voice.js";
import { cleanMp3, joinMp3 } from "./mp3.js";
import { CHECK, CHECK_SHAPE, NOTE, NOTE_SHAPE, OUTLINE, OUTLINE_SHAPE, SCRIPT, SCRIPT_SHAPE } from "./program-prompts.js";

export const MAX_VIDEOS = 10, WORDS_PER_MINUTE = 150, CHECKER = "anthropic/claude-sonnet-5.6";
const LIGHT = { retries: { limit: 2, delay: "5 seconds", backoff: "linear" }, timeout: "2 minutes" };
const PAID = { retries: { limit: 1, delay: "10 seconds", backoff: "constant" }, timeout: "5 minutes" };
export const dateText = ms => new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(ms);
// Como mucho n a la vez; devuelve los resultados en el orden de la lista.
export async function pool(items, n, f){
  const out = Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { for (let i; (i = next++) < items.length;) out[i] = await f(items[i], i) }));
  return out;
}

/* ---------- Piezas que no llaman a nadie: se prueban solas ---------- */
export function cleanOutline(o, notes, minutes){
  const used = new Set();
  const chapters = (o?.chapters || []).map(c => ({
    title: String(c.title || "").trim(), angle: String(c.angle || ""), minutes: Math.max(.3, Number(c.minutes) || 1),
    videos: [...new Set(c.videos || [])].filter(n => Number.isInteger(n) && n >= 1 && n <= notes && !used.has(n) && used.add(n)),
  })).filter(c => c.title && c.videos.length).slice(0, 6);
  if (!chapters.length) throw new AIError("format", "El modelo no ha devuelto una escaleta válida.");
  const sum = chapters.reduce((n, c) => n + c.minutes, 0); for (const c of chapters) c.minutes = c.minutes / sum * minutes;
  return { title: String(o.title || "Programa").trim().slice(0, 120), chapters, checks: (o.checks || []).filter(c => c.claim && c.query && chapters[c.chapter - 1]).slice(0, 5), dropped: o.dropped || [] };
}
// Devuelve lo que hay que corregir. Vacío = se puede leer en voz alta.
export function reviewScript(s, outline, { minutes, duo }){
  const faults = [], chapters = s?.chapters || [], turns = chapters.flatMap(c => c.turns || []), all = turns.map(t => t.text).join("\n"), goal = Math.round(minutes * WORDS_PER_MINUTE), n = words(all);
  if (chapters.length !== outline.chapters.length || chapters.some(c => !c.turns?.length)) faults.push(`It must have exactly ${outline.chapters.length} chapters, each with at least one turn.`);
  if (n < goal * .7 || n > goal * 1.3) faults.push(`It has ${n} words and must have about ${goal}.`);
  if (/https?:|www\.|[*_#`]{2,}|^\s*[-•]|\p{Extended_Pictographic}/mu.test(all)) faults.push("Remove links, lists, formatting marks and emojis: it is read aloud.");
  if (duo && (turns.length > 26 || turns.some(t => t.text.length > 700))) faults.push("Use 22 turns at most, each under 450 characters.");
  return faults;
}
// Reparte el guion en trozos que caben en una petición de voz.
export function voiceJobs(id, script, duo){
  return script.chapters.flatMap((c, n) =>
    (duo ? c.turns.map(t => [t.who === "B" ? "alvaro" : "diana", t.text]) : [["marta", c.turns.map(t => t.text).join(" ")]])
      .flatMap(([who, text]) => chunk(text, VOICES[who].limit).map(part => ({ who, text: part, chapter: n })))
      .map((j, k) => ({ ...j, key: `parte/${id}/${n}-${k}` })));
}
const noteText = (n, v, i) => `${i + 1}. ${v.title} | ${v.channel} | ${String(v.date || "").slice(0, 10)}\nKind: ${n.kind}. Story: ${n.topic}\n${n.what}\nStatements: ${n.claims.map(c => `(${c.type}) ${c.text}`).join(" / ") || "none"}`;

/* ---------- Llamadas ---------- */
const takeNote = async (env, v) => (await cached(env, "nota/" + v.id, 29, async () => {
  const r = await watch(env, v, { system: NOTE, name: "note", schema: NOTE_SHAPE, text: `Channel: ${v.channel}\nTitle: ${v.title}` });
  if (!sawVideo(r, v.sec) || !r.data.what) throw new AIError("unseen", "El modelo no ha podido ver el vídeo.");
  return { ...r.data, claims: (r.data.claims || []).slice(0, 5), cost: r.cost };
})).value;
export async function checkClaim(env, c, now){
  // El buscador usa el mensaje como consulta, así que la consulta va lo primero.
  const r = await ask(env, { model: CHECKER, system: CHECK, name: "check", schema: CHECK_SHAPE, maxTokens: 4000,
    plugins: [{ id: "web", engine: "exa", max_results: 5, search_prompt: "Web results for this statement:" }],
    text: `${c.query}\n\nStatement to check: ${c.claim}\nToday is ${dateText(now)}.` });
  const known = new Set(r.links.map(l => l.url)), sources = (r.data.sources || []).filter(s => /^https?:\/\//.test(s.url || "") && (!known.size || known.has(s.url))).slice(0, 3);
  const verdict = ["confirmed", "wrong"].includes(r.data.verdict) && !sources.length ? "unclear" : r.data.verdict; // sin una fuente comprobable no se da por bueno ni por falso
  return { chapter: c.chapter, claim: c.claim, verdict, note: r.data.note || "", sources, cost: r.cost };
}

// Un programa sin vídeos elegidos (el de la mañana) los busca él mismo, con las mismas reglas que la web.
export async function chooseVideos(env, p){
  const wanted = Math.min(MAX_VIDEOS, Math.max(3, Math.round(p.minutes / 1.2)));
  const list = await buildList({ ask: r => ask(env, r), yt: ytFor(env) }, p.request, { taste: p.taste, note: p.note, langs: p.langs, model: p.model, minutes: 0, now: p.today, fresh: await freshVideos(env, 7, p.today) });
  if (list.kind !== "shorts") throw new AIError("kind", "La petición del informativo tiene que ser sobre un tema, no sobre música.", true);
  return list.items.slice(0, wanted).map(({ options: [o] }) => ({ id: o.id, title: o.title, channel: o.channel, thumb: o.thumb, date: o.date, sec: o.sec }));
}

/* ---------- El programa ---------- */
export async function runProgram({ step, env, id, Fatal = Error, now = Date.now }){
  const save = async patch => {
    const d = await getDoc(env, "program", id); if (!d) throw new Fatal("El programa se ha borrado.");
    await putDocs(env, [{ kind: "program", id, at: Math.max(now(), d.at + 1), data: { ...d.data, ...patch } }]);
  };
  const paid = (name, f) => step.do(name, PAID, async () => { try { return await f() } catch (e){ throw e.fatal ? new Fatal(e.message) : e } });
  const tell = stage => step.do("aviso: " + stage, LIGHT, () => save({ stage }));
  try {
    const p = await step.do("leer", LIGHT, async () => {
      const d = await getDoc(env, "program", id); if (!d) throw new Fatal("El programa se ha borrado.");
      const prefs = (await getDoc(env, "pref", "general"))?.data || {}, taste = (await listDocs(env, "taste")).map(t => ({ id: t.id, ...t.data }));
      return { ...d.data, model: prefs.model || DEFAULT_MODEL, langs: prefs.langs || ["es", "en"], note: prefs.note || "", taste, today: now() };
    });
    if (!p.videos?.length){
      await tell("Eligiendo los vídeos…");
      p.videos = await paid("elegir", () => chooseVideos(env, p)); await step.do("apuntar vídeos", LIGHT, () => save({ videos: p.videos }));
    }
    p.about = tasteText(p.taste, p.note);
    const duo = p.format === "duo", videos = p.videos.slice(0, MAX_VIDEOS); let cost = 0;

    await tell(`Viendo ${videos.length} vídeos…`);
    const seen = await pool(videos, 4, v => paid("ver " + v.id, () => takeNote(env, v)).then(n => ({ v, n }), e => ({ v, error: e.message })));
    const good = seen.filter(x => x.n && x.n.kind !== "promo");
    if (!good.length) throw new Fatal(seen.find(x => x.error)?.error || "No había vídeos que sirvieran.");
    const notes = good.map((x, i) => noteText(x.n, x.v, i)).join("\n\n"); cost += good.reduce((t, x) => t + x.n.cost, 0);

    await tell("Decidiendo qué contar…");
    const plan = await paid("escaleta", async () => {
      const r = await ask(env, { model: p.model, system: OUTLINE, name: "outline", schema: OUTLINE_SHAPE, text: `Today is ${dateText(p.today)}.\nRequest: ${p.request}\nTarget length: ${p.minutes} minutes.${p.about}\n\nNotes:\n${notes}` });
      return { ...cleanOutline(r.data, good.length, p.minutes), cost: r.cost };
    }); cost += plan.cost;

    if (plan.checks.length) await tell("Contrastando los datos…");
    const checks = await pool(plan.checks, 3, (c, i) => paid("contrastar " + (i + 1), () => checkClaim(env, c, p.today)).catch(() => ({ chapter: c.chapter, claim: c.claim, verdict: "nothing", note: "", sources: [], cost: 0 })));
    cost += checks.reduce((t, c) => t + c.cost, 0);

    await tell("Escribiendo el guion…");
    const brief = `Today is ${dateText(p.today)}.\nRequest: ${p.request}${p.about}\n\nOutline:\n${plan.chapters.map((c, i) => `${i + 1}. ${c.title} (about ${Math.round(c.minutes * WORDS_PER_MINUTE)} words, notes ${c.videos.join(", ")}): ${c.angle}`).join("\n")}\nTotal: about ${Math.round(p.minutes * WORDS_PER_MINUTE)} words.\n\nNotes:\n${notes}\n\nChecks:\n${checks.map(c => `Chapter ${c.chapter}. "${c.claim}" → ${c.verdict}. ${c.note} ${c.sources.map(s => s.title).join(", ")}`).join("\n") || "none"}`;
    const write = (name, extra = "") => paid(name, async () => {
      const r = await ask(env, { model: p.model, system: SCRIPT({ duo }), name: "script", schema: SCRIPT_SHAPE, maxTokens: 16000, text: brief + extra });
      return { chapters: r.data?.chapters || [], cost: r.cost };
    });
    let script = await write("guion"), faults = reviewScript(script, plan, { minutes: p.minutes, duo }); cost += script.cost;
    if (faults.length){
      script = await write("guion corregido", `\n\nA previous version had these problems. Write it again without them:\n- ${faults.join("\n- ")}`);
      cost += script.cost; faults = reviewScript(script, plan, { minutes: p.minutes, duo });
    }
    if (faults.some(f => /chapters|links/.test(f))) throw new Fatal("El guion no ha salido bien. Prueba otra vez."); // si solo falla el largo, se acepta

    await tell("Grabando las voces…");
    const jobs = voiceJobs(id, script, duo);
    const parts = await pool(jobs, 4, j => paid("voz " + j.key, async () => {
      const v = await speak(env, j.text, j.who), a = cleanMp3(v.bytes);
      await env.AUDIO.put(j.key, a.bytes, { expirationTtl: 86400 });
      return { frames: a.frames, seconds: a.seconds, rate: a.rate, mono: a.mono, cost: v.cost };
    })); cost += parts.reduce((t, x) => t + x.cost, 0);

    const audio = await step.do("montar", LIGHT, async () => {
      const all = joinMp3(await Promise.all(jobs.map(async (j, i) => ({ ...parts[i], bytes: new Uint8Array(await env.AUDIO.get(j.key, "arrayBuffer")) }))));
      await env.AUDIO.put(`programa/${id}.mp3`, all.bytes, { expirationTtl: 30 * 86400 });
      return { seconds: all.seconds, bytes: all.bytes.length, starts: all.starts };
    });
    const starts = plan.chapters.map((_, n) => audio.starts[jobs.findIndex(j => j.chapter === n)]);
    await step.do("publicar", LIGHT, () => save({
      state: "ready", stage: "", error: "", title: p.title || plan.title, seconds: audio.seconds, bytes: audio.bytes, cost, readyAt: now(),
      dropped: plan.dropped.map(d => ({ id: good[d.video - 1]?.v.id, reason: d.reason })).filter(d => d.id),
      chapters: plan.chapters.map((c, n) => ({
        title: c.title, start: starts[n], seconds: (starts[n + 1] ?? audio.seconds) - starts[n], videos: c.videos.map(k => good[k - 1].v.id),
        checks: checks.filter(x => x.chapter === n + 1).map(({ claim, verdict, note, sources }) => ({ claim, verdict, note, sources })), script: script.chapters[n].turns,
      })),
    }));
    await step.do("limpiar", LIGHT, async () => { await Promise.all(jobs.map(j => env.AUDIO.delete(j.key))) }).catch(() => {}); // si no se borran, caducan solos en un día
  } catch (e){
    await step.do("avisar del fallo", LIGHT, () => save({ state: "failed", stage: "", error: String(e.message || "Algo ha fallado.").replace(/^(\w*Error: )+/, "") })).catch(() => {});
    throw e;
  }
}
