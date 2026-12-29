// Pure-JS ISO/IEC 18004 QR Code Generator (Byte Mode, ECC Level M, Versions 1..10)
// Zero external dependencies. Renders crisp vector SVG scannable on iOS & Android.

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function polyMul(p, q) {
  const r = new Uint8Array(p.length + q.length - 1);
  for (let i = 0; i < p.length; i++) {
    for (let j = 0; j < q.length; j++) r[i + j] ^= gfMul(p[i], q[j]);
  }
  return r;
}

function rsGenPoly(ecLen) {
  let g = new Uint8Array([1]);
  for (let i = 0; i < ecLen; i++) g = polyMul(g, new Uint8Array([1, EXP[i]]));
  return g;
}

function rsEncode(data, ecLen) {
  const g = rsGenPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 1; j < g.length; j++) res[i + j] ^= gfMul(g[j], coef);
    }
  }
  return res.slice(data.length);
}

// Level M specs: [version, totalCodewords, ecPerBlock, blocks: [[count, dataCw], ...], alignCenters]
const SPECS_M = [
  null,
  [1, 26, 10, [[1, 16]], []],
  [2, 44, 16, [[1, 28]], [6, 18]],
  [3, 70, 26, [[1, 44]], [6, 22]],
  [4, 100, 18, [[2, 32]], [6, 26]],
  [5, 134, 24, [[2, 43]], [6, 30]],
  [6, 172, 16, [[4, 27]], [6, 34]],
  [7, 196, 18, [[4, 31]], [6, 22, 38]],
  [8, 242, 22, [[2, 38], [2, 39]], [6, 24, 42]],
  [9, 292, 22, [[3, 36], [2, 37]], [6, 26, 46]],
  [10, 346, 26, [[4, 43], [1, 44]], [6, 28, 50]],
];

function getVersion(byteLen) {
  for (let v = 1; v < SPECS_M.length; v++) {
    const blocks = SPECS_M[v][3];
    const dataCap = blocks.reduce((s, [c, d]) => s + c * d, 0);
    const lenBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + lenBits + byteLen * 8;
    if (neededBits <= dataCap * 8) return v;
  }
  throw new Error(`QR payload too long (${byteLen} bytes)`);
}

function buildCodewords(bytes, version) {
  const [, , ecPerBlock, blockSpecs] = SPECS_M[version];
  const dataCap = blockSpecs.reduce((s, [c, d]) => s + c * d, 0);
  const bits = [];
  const push = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  push(0b0100, 4); // byte mode
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  // terminator
  const remaining = dataCap * 8 - bits.length;
  for (let i = 0; i < Math.min(4, remaining); i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const raw = new Uint8Array(dataCap);
  for (let i = 0; i < bits.length / 8; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j];
    raw[i] = v;
  }
  let padIdx = 0;
  const pads = [0xec, 0x11];
  for (let i = bits.length / 8; i < dataCap; i++) {
    raw[i] = pads[padIdx % 2];
    padIdx++;
  }
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const [count, cw] of blockSpecs) {
    for (let i = 0; i < count; i++) {
      const db = raw.slice(offset, offset + cw);
      offset += cw;
      dataBlocks.push(db);
      ecBlocks.push(rsEncode(db, ecPerBlock));
    }
  }
  const out = [];
  const maxData = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxData; i++) {
    for (const db of dataBlocks) if (i < db.length) out.push(db[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const eb of ecBlocks) out.push(eb[i]);
  }
  return out;
}

function bchFormat(formatBits) {
  let d = formatBits << 10;
  const poly = 0b10100110111;
  for (let i = 4; i >= 0; i--) {
    if ((d >>> (i + 10)) & 1) d ^= poly << i;
  }
  return ((formatBits << 10) | d) ^ 0b101010000010010;
}

function bchVersion(version) {
  let d = version << 12;
  const poly = 0b1111100100101;
  for (let i = 5; i >= 0; i--) {
    if ((d >>> (i + 12)) & 1) d ^= poly << i;
  }
  return (version << 12) | d;
}

function maskFn(id, r, c) {
  switch (id) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function makeBaseMatrix(version) {
  const size = version * 4 + 17;
  const m = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setModule = (r, c, v) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    m[r][c] = v ? 1 : 0;
    reserved[r][c] = 1;
  };

  const finder = (row, col) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark =
          inOuter &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setModule(rr, cc, dark ? 1 : 0);
      }
    }
  };

  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setModule(6, i, i % 2 === 0 ? 1 : 0);
    setModule(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Alignment patterns
  const centers = SPECS_M[version][4];
  for (const r of centers) {
    for (const c of centers) {
      if (reserved[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setModule(r + dr, c + dc, dark ? 1 : 0);
        }
      }
    }
  }

  // Dark module
  setModule(size - 8, 8, 1);

  // Reserve format info
  for (let i = 0; i <= 8; i++) {
    if (!reserved[8][i]) { m[8][i] = 0; reserved[8][i] = 1; }
    if (!reserved[i][8]) { m[i][8] = 0; reserved[i][8] = 1; }
  }
  for (let i = 0; i < 8; i++) {
    if (!reserved[8][size - 1 - i]) { m[8][size - 1 - i] = 0; reserved[8][size - 1 - i] = 1; }
  }
  for (let i = 0; i < 7; i++) {
    if (!reserved[size - 1 - i][8]) { m[size - 1 - i][8] = 0; reserved[size - 1 - i][8] = 1; }
  }

  // Version info for >= 7
  if (version >= 7) {
    const bits = bchVersion(version);
    for (let i = 0; i < 18; i++) {
      const bit = (bits >>> i) & 1;
      const a = Math.floor(i / 3);
      const b = (i % 3) + size - 11;
      setModule(a, b, bit);
      setModule(b, a, bit);
    }
  }

  return { size, m, reserved };
}

function applyFormat(m, size, maskId) {
  // ECC Level M = 00
  const bits = bchFormat((0b00 << 3) | maskId);
  for (let i = 0; i <= 5; i++) m[8][i] = (bits >>> (14 - i)) & 1;
  m[8][7] = (bits >>> 8) & 1;
  m[8][8] = (bits >>> 7) & 1;
  m[7][8] = (bits >>> 6) & 1;
  for (let i = 0; i <= 5; i++) m[5 - i][8] = (bits >>> i) & 1;

  for (let i = 0; i <= 7; i++) m[8][size - 1 - i] = (bits >>> i) & 1;
  for (let i = 0; i <= 6; i++) m[size - 7 + i][8] = (bits >>> (14 - i)) & 1;
}

function placeData(base, reserved, codewords, maskId) {
  const size = base.length;
  const m = base.map((row) => Int8Array.from(row));
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let up = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = up ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (reserved[row][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        if (maskFn(maskId, row, c)) bit ^= 1;
        m[row][c] = bit;
      }
    }
    up = !up;
  }
  applyFormat(m, size, maskId);
  return m;
}

function scorePenalty(m) {
  const n = m.length;
  let score = 0;
  // Rule 1: runs of >= 5
  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (m[r][c] === m[r][c - 1]) run++;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    if (run >= 5) score += run - 2;
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (m[r][c] === m[r - 1][c]) run++;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    if (run >= 5) score += run - 2;
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
    }
  }
  // Rule 4: dark ratio
  let dark = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) dark++;
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

export function encodeQRMatrix(text) {
  const bytes = Buffer.from(String(text), 'utf8');
  const version = getVersion(bytes.length);
  const codewords = buildCodewords(bytes, version);
  const { m: base, reserved } = makeBaseMatrix(version);
  let best = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = placeData(base, reserved, codewords, mask);
    const s = scorePenalty(candidate);
    if (s < bestScore) {
      bestScore = s;
      best = candidate;
    }
  }
  return best;
}

export function generateQRSvg(text, { size = 240, margin = 4, dark = '#171717', light = '#FFFFFF' } = {}) {
  const matrix = encodeQRMatrix(text);
  const n = matrix.length;
  const view = n + margin * 2;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) d += `M${c + margin},${r + margin}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view} ${view}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${view}" height="${view}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}
