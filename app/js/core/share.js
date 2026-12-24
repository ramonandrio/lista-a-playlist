// Una lista dentro de un enlace: quien lo recibe la ve y la reproduce sin código y sin que el servidor guarde nada.
const b64 = b => btoa(Array.from(b, x => String.fromCharCode(x)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function encodeList({ name, kind, items }){
  const rows = items.map(o => [o.id, o.title.slice(0, 90), o.channel.slice(0, 40), Math.round(o.sec)]);
  return b64(await pipe(new TextEncoder().encode(JSON.stringify([1, name, kind === "songs" ? 1 : 0, rows])), new CompressionStream("deflate-raw")));
}
export async function decodeList(text){ // devuelve null si el enlace está roto
  try {
    const [v, name, songs, rows] = JSON.parse(new TextDecoder().decode(await pipe(unb64(text), new DecompressionStream("deflate-raw"))));
    if (v !== 1 || !Array.isArray(rows)) return null;
    const items = rows.filter(r => /^[\w-]{11}$/.test(r[0])).slice(0, 60).map(([id, title, channel, sec]) => ({ id, title: String(title), channel: String(channel), sec: Number(sec) || 0, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, date: "", views: 0, short: !songs }));
    return items.length ? { name: String(name).slice(0, 150), kind: songs ? "songs" : "shorts", items } : null;
  } catch { return null }
}
