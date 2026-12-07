// Generador de códigos QR sin dependencias ni Internet: modo byte, corrección M, versiones 1 a 6 (hasta 106 bytes).
const qr = (() => {
  const TABLE = [null, [16, 10, 1], [28, 16, 1], [44, 26, 1], [32, 18, 2], [43, 24, 2], [27, 16, 4]];
  const mul = (x, y) => {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  };
  const divisor = (degree) => {
    const r = new Array(degree).fill(0);
    r[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < r.length; j++) {
        r[j] = mul(r[j], root);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      root = mul(root, 2);
    }
    return r;
  };
  const remainder = (data, div) => {
    const r = div.map(() => 0);
    for (const b of data) {
      const factor = b ^ r.shift();
      r.push(0);
      div.forEach((c, i) => {
        r[i] ^= mul(c, factor);
      });
    }
    return r;
  };
  const encode = (text) => {
    const bytes = Array.from(new TextEncoder().encode(text));
    let version = 1;
    while (version < TABLE.length && TABLE[version][0] * TABLE[version][2] * 8 < 12 + bytes.length * 8)
      version++;
    if (version >= TABLE.length) throw Error("Texto demasiado largo para el QR");
    const [dataPerBlock, eccLen, blocks] = TABLE[version];
    const capacity = dataPerBlock * blocks * 8;
    const bits = [];
    const push = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    push(4, 4);
    push(bytes.length, 8);
    bytes.forEach((b) => push(b, 8));
    push(0, Math.min(4, capacity - bits.length));
    push(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
    const div = divisor(eccLen),
      dataBlocks = [],
      eccBlocks = [];
    for (let b = 0; b < blocks; b++) {
      const block = data.slice(b * dataPerBlock, (b + 1) * dataPerBlock);
      dataBlocks.push(block);
      eccBlocks.push(remainder(block, div));
    }
    const codewords = [];
    for (let i = 0; i < dataPerBlock; i++) dataBlocks.forEach((bl) => codewords.push(bl[i]));
    for (let i = 0; i < eccLen; i++) eccBlocks.forEach((bl) => codewords.push(bl[i]));

    const size = version * 4 + 17;
    const grid = Array.from({ length: size }, () => new Array(size).fill(false));
    const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => {
      grid[y][x] = dark;
      fixed[y][x] = true;
    };
    for (let i = 0; i < size; i++) {
      set(6, i, i % 2 === 0);
      set(i, 6, i % 2 === 0);
    }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.max(Math.abs(dx), Math.abs(dy)),
            x = cx + dx,
            y = cy + dy;
          if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
        }
    };
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);
    if (version > 1) {
      const c = size - 7;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    const format = (mask) => {
      const d = mask; // nivel M = 00
      let rem = d;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const f = ((d << 10) | rem) ^ 0x5412,
        bit = (i) => ((f >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6));
      set(8, 8, bit(7));
      set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    };
    format(0);
    let k = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++)
        for (let j = 0; j < 2; j++) {
          const x = right - j,
            y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
          if (!fixed[y][x] && k < codewords.length * 8) {
            grid[y][x] = ((codewords[k >>> 3] >>> (7 - (k & 7))) & 1) === 1;
            k++;
          }
        }
    }
    const masks = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    const applyMask = (m) => {
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) if (!fixed[y][x] && masks[m](x, y)) grid[y][x] = !grid[y][x];
    };
    const penalty = () => {
      let p = 0,
        dark = 0;
      for (let a = 0; a < size; a++) {
        let runRow = 1,
          runCol = 1;
        for (let b = 1; b < size; b++) {
          if (grid[a][b] === grid[a][b - 1]) {
            runRow++;
            if (runRow === 5) p += 3;
            else if (runRow > 5) p++;
          } else runRow = 1;
          if (grid[b][a] === grid[b - 1][a]) {
            runCol++;
            if (runCol === 5) p += 3;
            else if (runCol > 5) p++;
          } else runCol = 1;
        }
      }
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          if (grid[y][x]) dark++;
          if (x < size - 1 && y < size - 1) {
            const c = grid[y][x];
            if (c === grid[y][x + 1] && c === grid[y + 1][x] && c === grid[y + 1][x + 1]) p += 3;
          }
        }
      return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
    };
    let best = 0,
      bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m);
      format(m);
      const score = penalty();
      if (score < bestScore) {
        best = m;
        bestScore = score;
      }
      applyMask(m);
    }
    applyMask(best);
    format(best);
    return grid;
  };
  // Devuelve el tamaño (con margen) y un path SVG con los módulos oscuros.
  const svgPath = (text, margin = 4) => {
    const grid = encode(text);
    let d = "";
    grid.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) d += `M${x + margin} ${y + margin}h1v1h-1z`;
      }),
    );
    return { size: grid.length + margin * 2, d };
  };
  return { encode, svgPath };
})();

export const generarMatrizQr = qr.encode;
export const generarPathQr = qr.svgPath;
