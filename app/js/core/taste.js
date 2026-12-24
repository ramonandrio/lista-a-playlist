// Gustos: {id, t: título, c: canal, short, v}. v: 2/-2 si lo ha dicho la persona, 1/-1 si se deduce de lo que ve o salta, 0 si solo lo ha visto.
export const merged = (old, v) => old && Math.abs(old.v) === 2 && Math.abs(v) < 2 ? old.v : v; // lo que dice manda sobre lo que se deduce
const NAMES = { es: "Spanish", en: "English", pt: "Portuguese", it: "Italian", fr: "French" };
export const langText = langs => "\n\nLanguages this person accepts for shorts: " + ((langs || []).map(l => NAMES[l]).filter(Boolean).join(", ") || "any") + ".";
export function tasteText(items, note = ""){ // items: del más nuevo al más antiguo
  const pick = (v, n) => items.filter(x => x.v === v).slice(0, n).map(x => `- [${x.short ? "short" : "song"}] ${(x.t || "").slice(0, 120)}${x.short ? " | " + (x.c || "") : ""}`).join("\n");
  const parts = [["Preferences in the user's own words", note.trim()], ["Liked", pick(2, 30)], ["Disliked", pick(-2, 30)], ["Played to the end (weak signal)", pick(1, 15)], ["Skipped early (weak signal)", pick(-1, 15)]].filter(x => x[1]);
  return parts.length ? "\n\n<taste>\n" + parts.map(x => x[0] + ":\n" + x[1]).join("\n\n") + "\n</taste>" : "";
}
