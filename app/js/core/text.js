// Funciones de texto y tiempo sin nada de pantalla. Vienen de la web actual y ya están probadas.
export function videoIdFrom(s){
  const m = String(s).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})(?![\w-])/);
  return m && m[1];
}
export function parseSongs(text){
  const seen = new Set();
  return text.split(/\r?\n/)
    .map(l => l.replace(/\t+/g, " ").replace(/^\s*(?:\d{1,3}\s*[.)](?:-|\s)\s*|[-–•*]\s+)/, "").trim())
    .filter(l => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()));
}
export const seconds = d => { const m = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d || ""); return m ? (m[1] || 0) * 86400 + (m[2] || 0) * 3600 + (m[3] || 0) * 60 + +(m[4] || 0) : 0 };
export const plain = t => String(t).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
export const longTime = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + m % 60 + " min" : "") };
export const clock = s => { const t = Math.max(0, Math.floor(s)), h = Math.floor(t / 3600), p = n => String(n).padStart(2, "0"); return (h ? h + ":" + p(Math.floor(t / 60) % 60) : Math.floor(t / 60)) + ":" + p(t % 60) };
export function ago(iso, now = Date.now()){
  if (!iso) return "";
  const d = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
  return d <= 0 ? "hoy" : d === 1 ? "ayer" : d < 7 ? `hace ${d} días` : new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short", ...(new Date(iso).getFullYear() !== new Date(now).getFullYear() && { year: "numeric" }) });
}
// Parte un texto en trozos que no pasen del límite, cortando siempre al final de una frase.
export function chunk(text, limit){
  const out = [];
  for (const s of text.replace(/\s+/g, " ").trim().match(/[^.!?…]+[.!?…]+["»)]*\s*|[^.!?…]+$/g) || []){
    if (out.length && (out.at(-1) + s).trimEnd().length <= limit) out[out.length - 1] += s;
    else for (let rest = s; rest; ){ const cut = rest.length <= limit ? rest.length : (rest.lastIndexOf(" ", limit) + 1 || limit); out.push(rest.slice(0, cut)); rest = rest.slice(cut) }
  }
  return out.map(x => x.trim()).filter(Boolean);
}
export const words = t => (String(t).match(/[\p{L}\p{N}]+/gu) || []).length;
