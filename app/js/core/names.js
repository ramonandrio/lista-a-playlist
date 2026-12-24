// Nombres para una lista de canciones pegadas, a partir de los artistas. Viene de la web anterior.
export function songNames(rows, now = new Date()){
  const songs = rows.map(r => {
    const o = r.options[r.sel], text = /^https?:/.test(r.q) ? o?.title : r.q, m = (text || "").match(/^(.+?)\s+[-–—]\s+(.+)$/), channel = (o?.channel || "").replace(/\s+-\s+Topic$|\s*VEVO$/i, "").trim();
    return m ? { a: m[1].trim(), b: m[2].trim() } : { a: channel, b: text || "", fixed: true };
  });
  if (!songs.length) return ["Mi lista"];
  // Si lo que se repite está a la derecha, la lista viene como «Canción - Artista».
  const split = songs.filter(x => !x.fixed), uniq = k => new Set(split.map(x => x[k].toLowerCase())).size, flip = uniq("b") < uniq("a"), count = new Map();
  for (const x of songs){ const artist = flip && !x.fixed ? x.b : x.a; if (!artist) continue; const k = artist.toLowerCase(), c = count.get(k) || { artist, n: 0 }; c.n++; count.set(k, c) }
  const top = [...count.values()].sort((x, y) => y.n - x.n).map(x => x.artist), out = [], y = w => (/^h?i(?!e)/i.test(w) ? " e " : " y ") + w;
  if (top.length === 1) out.push("Lo mejor de " + top[0], "Solo " + top[0]); else if (top.length === 2) out.push(top[0] + y(top[1])); else if (top.length === 3) out.push(top[0] + ", " + top[1] + y(top[2])); else if (top.length) out.push(`${top[0]}, ${top[1]} y más`);
  const first = flip && !songs[0].fixed ? songs[0].a : songs[0].b, rest = songs.length - 1; out.push(rest ? `${first} y ${rest} más` : first, "Mezcla de " + now.toLocaleDateString("es", { month: "long", year: "numeric" }));
  return [...new Set(out.map(n => n.replace(/[<>]/g, "").slice(0, 150).trim()))].filter(Boolean);
}
