// Código QR de un texto corto (hasta 134 caracteres sencillos), sin librerías. Devuelve una cuadrícula de true (negro) y false.
// Versiones 1 a 6, corrección baja (L), modo bytes: de sobra para un enlace.
const SIZES = [[19, 7, 1], [34, 10, 1], [55, 15, 1], [80, 20, 1], [108, 26, 1], [136, 18, 2]]; // por versión: bytes de datos, bytes de corrección por bloque, bloques
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++){ EXP[i] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 0x11d : 0) }
const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
function correction(data, n){ // Reed-Solomon
  const gen = Array(n).fill(0); gen[n - 1] = 1;
  for (let i = 0, root = 1; i < n; i++, root = mul(root, 2)) for (let j = 0; j < n; j++){ gen[j] = mul(gen[j], root); if (j + 1 < n) gen[j] ^= gen[j + 1] }
  const rest = Array(n).fill(0);
  for (const b of data){ const f = b ^ rest.shift(); rest.push(0); gen.forEach((g, k) => { rest[k] ^= mul(g, f) }) }
  return rest;
}
const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => ((x / 3 | 0) + (y / 2 | 0)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];

export function qr(text){
  const bytes = [...new TextEncoder().encode(text)], v = SIZES.findIndex(([room]) => bytes.length <= room - 2) + 1;
  if (!v) throw new Error("Texto demasiado largo para el QR");
  const [room, extra, blocks] = SIZES[v - 1], bits = [];
  const add = (value, n) => { for (let i = n - 1; i >= 0; i--) bits.push(value >> i & 1) };
  add(4, 4); add(bytes.length, 8); bytes.forEach(b => add(b, 8)); add(0, Math.min(4, room * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0xec; data.length < room; pad ^= 0xfd) data.push(pad);
  const per = room / blocks, parts = Array.from({ length: blocks }, (_, b) => data.slice(b * per, (b + 1) * per)), fixes = parts.map(p => correction(p, extra)), stream = [];
  for (let i = 0; i < per; i++) parts.forEach(p => stream.push(p[i]));
  for (let i = 0; i < extra; i++) fixes.forEach(f => stream.push(f[i]));

  const size = 17 + 4 * v, dark = Array.from({ length: size }, () => Array(size).fill(false)), fixed = dark.map(r => r.map(() => false));
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < size && y < size){ dark[y][x] = !!on; fixed[y][x] = true } };
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++){ const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4) }
  for (let i = 8; i < size - 8; i++){ set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0) }
  if (v > 1){ const c = 4 * v + 10; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1) }
  function format(mask){ // corrección L (01) y la máscara, con su propia protección
    const d = 1 << 3 | mask; let rem = d; for (let i = 0; i < 10; i++) rem = rem << 1 ^ (rem >> 9) * 0x537;
    const f = (d << 10 | rem) ^ 0x5412, bit = i => f >> i & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, 1);
  }
  format(0); // reserva el sitio antes de colocar los datos
  const cells = [];
  for (let right = size - 1, i = 0; right >= 1; right -= 2){
    if (right === 6) right = 5;
    for (let n = 0; n < size; n++) for (let j = 0; j < 2; j++){
      const x = right - j, y = (right + 1 & 2) === 0 ? size - 1 - n : n;
      if (!fixed[y][x]){ dark[y][x] = i < stream.length * 8 && !!(stream[i >> 3] >> 7 - (i & 7) & 1); cells.push([x, y]); i++ }
    }
  }
  // La máscara que deje menos filas y columnas con muchos seguidos del mismo color: se lee mejor.
  const flip = m => { for (const [x, y] of cells) if (!MASKS[m](x, y)) dark[y][x] = !dark[y][x] };
  const runs = () => { let p = 0; for (let a = 0; a < size; a++) for (const line of [dark[a], dark.map(r => r[a])]){ let n = 1; for (let b = 1; b <= size; b++){ if (b < size && line[b] === line[b - 1]) n++; else { if (n >= 5) p += n - 2; n = 1 } } } return p };
  let best = 0, least = Infinity;
  for (let m = 0; m < 8; m++){ flip(m); format(m); const p = runs(); if (p < least){ least = p; best = m } flip(m) }
  flip(best); format(best);
  return dark;
}
