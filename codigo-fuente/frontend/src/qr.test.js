// Pruebas del generador de QR: cada código se vuelve a leer con un decodificador mínimo independiente.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generarMatrizQr } from "./qr.js";

const exp = [],
  log = [];
let x = 1;
for (let i = 0; i < 255; i++) {
  exp[i] = x;
  log[x] = i;
  x <<= 1;
  if (x & 256) x ^= 0x11d;
}
const gmul = (a, b) => (a && b ? exp[(log[a] + log[b]) % 255] : 0);
const T = { 1: [16, 10, 1], 2: [28, 16, 1], 3: [44, 26, 1], 4: [32, 18, 2], 5: [43, 24, 2], 6: [27, 16, 4] };
function decode(g) {
  const n = g.length,
    v = (n - 17) / 4;
  // formato copia 1 (alrededor del buscador superior izquierdo), bits 14..0
  const pos = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ]; // (x,y) para bit i
  let f = 0;
  pos.forEach(([X, Y], i) => {
    if (g[Y][X]) f |= 1 << i;
  });
  let f2 = 0;
  for (let i = 0; i < 8; i++) if (g[8][n - 1 - i]) f2 |= 1 << i;
  for (let i = 8; i < 15; i++) if (g[n - 15 + i][8]) f2 |= 1 << i;
  if (f !== f2) throw "copias de formato distintas";
  const fmt = (f ^ 0x5412) >> 10;
  if (fmt >> 3 !== 0) throw "nivel no es M";
  const mask = fmt & 7;
  // módulos de función (independiente del encoder)
  const fn = Array.from({ length: n }, () => Array(n).fill(false));
  const mark = (x0, y0, w, h) => {
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < n && y < n) fn[y][x] = true;
  };
  mark(0, 0, 9, 9);
  mark(n - 8, 0, 8, 9);
  mark(0, n - 8, 9, 8);
  mark(6, 0, 1, n);
  mark(0, 6, n, 1);
  if (v > 1) mark(n - 9, n - 9, 5, 5);
  const mf = [
    (x, y) => (x + y) % 2 == 0,
    (x, y) => y % 2 == 0,
    (x) => x % 3 == 0,
    (x, y) => (x + y) % 3 == 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 == 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) == 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 == 0,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 == 0,
  ][mask];
  const bits = [];
  for (let col = n - 1, up = true; col > 0; col -= 2, up = !up) {
    if (col === 6) col--;
    for (let k = 0; k < n; k++) {
      const y = up ? n - 1 - k : k;
      for (const xx of [col, col - 1]) {
        if (!fn[y][xx]) bits.push((g[y][xx] ? 1 : 0) ^ (mf(xx, y) ? 1 : 0));
      }
    }
  }
  const [dpb, ecc, nb] = T[v],
    total = (dpb + ecc) * nb;
  const cw = [];
  for (let i = 0; i < total; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    cw.push(b);
  }
  const blocks = Array.from({ length: nb }, () => []);
  let k = 0;
  for (let i = 0; i < dpb; i++) for (let b = 0; b < nb; b++) blocks[b].push(cw[k++]);
  for (let i = 0; i < ecc; i++) for (let b = 0; b < nb; b++) blocks[b].push(cw[k++]);
  for (const bl of blocks)
    for (let i = 0; i < ecc; i++) {
      let s = 0;
      for (const c of bl) s = gmul(s, exp[i]) ^ c;
      if (s) throw "síndrome RS no nulo";
    }
  const data = blocks.flatMap((bl) => bl.slice(0, dpb));
  const db = data.flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (b >> i) & 1));
  let p = 0;
  const rd = (l) => {
    let r = 0;
    for (let i = 0; i < l; i++) r = (r << 1) | db[p++];
    return r;
  };
  if (rd(4) !== 4) throw "modo no byte";
  const len = rd(8);
  const out = [];
  for (let i = 0; i < len; i++) out.push(rd(8));
  return { v, mask, text: new TextDecoder().decode(new Uint8Array(out)) };
}

test("los enlaces de jueces se leen igual que se generaron", () => {
  const casos = [
    "a",
    "http://192.168.1.10:3000/juez/0123456789abcdef0123456789abcdef",
    "http://255.255.255.255:65535/juez/0123456789abcdef0123456789abcdef",
    "ñandú " + "x".repeat(50),
    "y".repeat(106),
  ];
  for (let i = 0; i < 30; i++) casos.push(`http://10.0.${i}.${(i * 7) % 255}:3000/juez/${"c".repeat(i)}`);
  for (const texto of casos) assert.equal(decode(generarMatrizQr(texto)).text, texto);
});

test("rechaza textos que no entran en el QR", () => {
  assert.throws(() => generarMatrizQr("z".repeat(107)));
});
