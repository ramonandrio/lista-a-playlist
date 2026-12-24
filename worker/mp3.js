// Une varios MP3 en uno sin volver a codificar. Cada voz llega como un MP3 completo, con etiquetas y una cabecera
// «Xing/Info» que dice cuánto dura ESE trozo: si se deja, el reproductor cree que el programa acaba en el primer trozo.
const RATE = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
const KBPS_1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], KBPS_2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
function frame(b, i){
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const v = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, k = b[i + 2] >> 4, r = (b[i + 2] >> 2) & 3;
  if (v === 1 || layer !== 1 || k === 0 || k === 15 || r === 3) return null; // solo MPEG capa III
  const rate = RATE[v][r], samples = v === 3 ? 1152 : 576;
  return { size: Math.floor(samples / 8 * (v === 3 ? KBPS_1 : KBPS_2)[k] * 1000 / rate) + ((b[i + 2] >> 1) & 1), seconds: samples / rate, rate, mono: b[i + 3] >> 6 === 3, v, crc: !(b[i + 1] & 1) };
}
const text = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));

/* Deja solo el audio de un MP3 y cuenta lo que dura. Se usa una vez por voz, al recibirla. */
export function cleanMp3(input){
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  let i = 0;
  while (text(b, i, 3) === "ID3") i += 10 + ((b[i + 6] & 127) << 21 | (b[i + 7] & 127) << 14 | (b[i + 8] & 127) << 7 | b[i + 9] & 127) + (b[i + 5] & 16 ? 10 : 0);
  for (; i < b.length; i++){ const f = frame(b, i); if (f && (i + f.size >= b.length || frame(b, i + f.size))) break }
  let f = frame(b, i);
  if (!f) throw new Error("El audio no es un MP3 válido");
  const side = f.v === 3 ? (f.mono ? 17 : 32) : (f.mono ? 9 : 17), tag = text(b, i + 4 + (f.crc ? 2 : 0) + side, 4);
  if (tag === "Xing" || tag === "Info" || text(b, i + 36, 4) === "VBRI") i += f.size;
  const start = i, first = frame(b, i); let frames = 0;
  while ((f = frame(b, i)) && i + f.size <= b.length){ frames++; i += f.size }
  if (!frames) throw new Error("El MP3 no contiene audio");
  return { bytes: b.subarray(start, i), frames, seconds: frames * first.seconds, rate: first.rate, mono: first.mono };
}

/* Une trozos ya limpios y les pone delante una cabecera con la duración total.
   parts: [{bytes, frames, seconds, rate, mono}], tal como los da cleanMp3 */
export function joinMp3(parts){
  if (parts.some(p => p.rate !== parts[0].rate || p.mono !== parts[0].mono)) throw new Error("Las voces tienen formatos distintos y no se pueden unir");
  const first = parts[0].bytes, f = frame(first, 0), head = new Uint8Array(f.size), view = new DataView(head.buffer);
  head.set(first.subarray(0, 4)); head[1] |= 1; // misma cabecera, sin CRC
  const at = 4 + (f.v === 3 ? (f.mono ? 17 : 32) : (f.mono ? 9 : 17)), size = parts.reduce((n, p) => n + p.bytes.length, head.length);
  [..."Xing"].forEach((c, k) => { head[at + k] = c.charCodeAt(0) });
  view.setUint32(at + 4, 3); view.setUint32(at + 8, parts.reduce((n, p) => n + p.frames, 0)); view.setUint32(at + 12, size); // 3 = «trae número de bloques y de bytes»
  const bytes = new Uint8Array(size); bytes.set(head);
  let pos = head.length, t = 0;
  const starts = parts.map(p => { const s = t; bytes.set(p.bytes, pos); pos += p.bytes.length; t += p.seconds; return s });
  return { bytes, seconds: t, starts }; // starts: segundo en que empieza cada trozo, para los capítulos
}
