/**
 * Zero-dependency ISO/IEC 18004 QR Code Version 2-M (25x25) encoder in Byte mode.
 * Supports up to 26 UTF-8 bytes (ideal for 15-digit SEGA Friend Codes).
 */

const QR_SIZE = 25;
const DATA_CODEWORDS = 28; // Version 2-M capacity
const EC_CODEWORDS = 16; // Version 2-M EC codewords (1 block)

// Precompute GF(256) exp/log tables with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildRsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

const RS_GEN_16 = buildRsGenerator(EC_CODEWORDS);

function computeReedSolomon(data: Uint8Array): Uint8Array {
  const rem = new Uint8Array(EC_CODEWORDS);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < EC_CODEWORDS - 1; j++) {
      rem[j] = rem[j + 1] ^ gfMul(RS_GEN_16[j + 1], factor);
    }
    rem[EC_CODEWORDS - 1] = gfMul(RS_GEN_16[EC_CODEWORDS], factor);
  }
  return rem;
}

function encodeDataCodewords(text: string): Uint8Array {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > DATA_CODEWORDS - 2) {
    throw new Error(`QR payload exceeds Version 2-M limit (${DATA_CODEWORDS - 2} bytes)`);
  }

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode indicator
  pushBits(bytes.length, 8); // Character count (8 bits for V1-V9 byte mode)
  for (const b of bytes) pushBits(b, 8);

  const maxBits = DATA_CODEWORDS * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const out = new Uint8Array(DATA_CODEWORDS);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    out[byteIdx++] = b;
  }
  const padBytes = [0xec, 0x11];
  let padTurn = 0;
  while (byteIdx < DATA_CODEWORDS) {
    out[byteIdx++] = padBytes[padTurn++ & 1];
  }
  return out;
}

function computeFormatBits(maskPattern: number): number {
  // Error correction M = 00
  const data = (0b00 << 3) | (maskPattern & 0b111);
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= poly << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function applyMaskCondition(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function placeFormatInfo(grid: boolean[][], formatBits: number): void {
  const bit = (i: number) => Boolean((formatBits >>> i) & 1);
  // Top-left around finder
  const tlCoords: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = tlCoords[i];
    grid[r][c] = bit(14 - i);
  }
  // Bottom-left and top-right
  for (let i = 0; i < 7; i++) {
    grid[QR_SIZE - 1 - i][8] = bit(14 - i);
  }
  for (let i = 0; i < 8; i++) {
    grid[8][QR_SIZE - 8 + i] = bit(7 - i);
  }
}

function scorePenalty(grid: boolean[][]): number {
  let penalty = 0;
  // Rule 1: runs of 5+ same color
  for (let r = 0; r < QR_SIZE; r++) {
    let run = 1;
    for (let c = 1; c < QR_SIZE; c++) {
      if (grid[r][c] === grid[r][c - 1]) {
        run++;
        if (run === 5) penalty += 3;
        else if (run > 5) penalty += 1;
      } else {
        run = 1;
      }
    }
  }
  for (let c = 0; c < QR_SIZE; c++) {
    let run = 1;
    for (let r = 1; r < QR_SIZE; r++) {
      if (grid[r][c] === grid[r - 1][c]) {
        run++;
        if (run === 5) penalty += 3;
        else if (run > 5) penalty += 1;
      } else {
        run = 1;
      }
    }
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < QR_SIZE - 1; r++) {
    for (let c = 0; c < QR_SIZE - 1; c++) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }
  // Rule 4: balance of dark modules
  let dark = 0;
  for (let r = 0; r < QR_SIZE; r++) {
    for (let c = 0; c < QR_SIZE; c++) {
      if (grid[r][c]) dark++;
    }
  }
  const pct = (dark * 100) / (QR_SIZE * QR_SIZE);
  penalty += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return penalty;
}

/**
 * Generate a scannable 25x25 QR Code matrix (Version 2-M) for strings up to 26 UTF-8 bytes.
 */
export function generateQrMatrix(text: string): boolean[][] {
  const data = encodeDataCodewords(text);
  const ec = computeReedSolomon(data);
  const codewords = new Uint8Array(DATA_CODEWORDS + EC_CODEWORDS);
  codewords.set(data, 0);
  codewords.set(ec, DATA_CODEWORDS);

  const baseGrid: boolean[][] = Array.from({ length: QR_SIZE }, () =>
    Array<boolean>(QR_SIZE).fill(false)
  );
  const reserved: boolean[][] = Array.from({ length: QR_SIZE }, () =>
    Array<boolean>(QR_SIZE).fill(false)
  );

  const setFn = (r: number, c: number, val: boolean) => {
    if (r < 0 || r >= QR_SIZE || c < 0 || c >= QR_SIZE) return;
    baseGrid[r][c] = val;
    reserved[r][c] = true;
  };

  // 3 Finder patterns + 1-module white separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= QR_SIZE || c < 0 || c >= QR_SIZE) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFn(r, c, inOuter && (onBorder || inCore));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, QR_SIZE - 7);
  drawFinder(QR_SIZE - 7, 0);

  // Version 2 alignment pattern centered at (18, 18)
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setFn(18 + dr, 18 + dc, dist === 0 || dist === 2);
    }
  }

  // Timing patterns
  for (let i = 8; i < QR_SIZE - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Dark module at (4*version + 9, 8) = (17, 8)
  setFn(17, 8, true);

  // Reserve format info areas
  for (let i = 0; i < 9; i++) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][QR_SIZE - 1 - i] = true;
    reserved[QR_SIZE - 1 - i][8] = true;
  }

  // Place data + EC bits in standard 2-column zig-zag order
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let rightCol = QR_SIZE - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5; // skip vertical timing column
    for (let step = 0; step < QR_SIZE; step++) {
      const r = upward ? QR_SIZE - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = rightCol + dc;
        if (reserved[r][c]) continue;
        const bit =
          bitIdx < totalBits
            ? Boolean((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1)
            : false;
        bitIdx++;
        baseGrid[r][c] = bit;
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 mask patterns and pick lowest penalty
  let bestGrid = baseGrid;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseGrid.map((row, r) =>
      row.map((val, c) => (reserved[r][c] ? val : val !== applyMaskCondition(mask, r, c)))
    );
    placeFormatInfo(candidate, computeFormatBits(mask));
    const score = scorePenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }

  return bestGrid;
}
