/**
 * 极简零依赖 QR Code 矩阵生成器（ISO/IEC 18004 Byte Mode, Error Correction Level L, Version 1..6）
 * 最大支持 134 字节 UTF-8 载荷，足以编码网易云/QQ 音乐等所有扫码登录 URL。
 */

interface VersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecCodewordsPerBlock: number;
  blocks: number;
  alignmentCenters: number[];
}

// Level L 规格表（Version 1..10，最大支持 271 字节 UTF-8 载荷）
const VERSION_SPECS: VersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, ecCodewordsPerBlock: 7, blocks: 1, alignmentCenters: [] },
  { version: 2, size: 25, dataCodewords: 34, ecCodewordsPerBlock: 10, blocks: 1, alignmentCenters: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, ecCodewordsPerBlock: 15, blocks: 1, alignmentCenters: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, ecCodewordsPerBlock: 20, blocks: 1, alignmentCenters: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, ecCodewordsPerBlock: 26, blocks: 1, alignmentCenters: [6, 30] },
  { version: 6, size: 41, dataCodewords: 136, ecCodewordsPerBlock: 18, blocks: 2, alignmentCenters: [6, 34] },
  { version: 7, size: 45, dataCodewords: 156, ecCodewordsPerBlock: 20, blocks: 2, alignmentCenters: [6, 22, 38] },
  { version: 8, size: 49, dataCodewords: 194, ecCodewordsPerBlock: 24, blocks: 2, alignmentCenters: [6, 24, 42] },
  { version: 9, size: 53, dataCodewords: 232, ecCodewordsPerBlock: 30, blocks: 2, alignmentCenters: [6, 26, 46] },
  { version: 10, size: 57, dataCodewords: 274, ecCodewordsPerBlock: 18, blocks: 4, alignmentCenters: [6, 28, 50] },
];

// GF(256) 对数表（本原多项式 0x11D）
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j += 1) {
      rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
    }
    rem[ecCount - 1] = gfMul(gen[ecCount], factor);
  }
  return rem;
}

function utf8Bytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const out: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    let cp = str.codePointAt(i) ?? 0;
    if (cp > 0xffff) i += 1;
    if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    }
  }
  return new Uint8Array(out);
}

function buildCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
  };

  // Mode indicator: Byte (0100) + length (8 bits for V1..9, 16 bits for V10+)
  const lenBits = spec.version >= 10 ? 16 : 8;
  pushBits(0b0100, 4);
  pushBits(bytes.length, lenBits);
  for (let i = 0; i < bytes.length; i += 1) pushBits(bytes[i], 8);

  const totalDataBits = spec.dataCodewords * 8;
  const termLen = Math.min(4, totalDataBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(spec.dataCodewords);
  for (let i = 0; i < bits.length / 8; i += 1) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) byte = (byte << 1) | bits[i * 8 + b];
    data[i] = byte;
  }

  let padToggle = 0;
  for (let i = bits.length / 8; i < spec.dataCodewords; i += 1) {
    data[i] = padToggle === 0 ? 0xec : 0x11;
    padToggle ^= 1;
  }

  // 分块计算 RS 纠错码并交织（V10 Level L 为 2×68 + 2×69 不均等块）
  const baseBlockSize = Math.floor(spec.dataCodewords / spec.blocks);
  const extraBlocks = spec.dataCodewords % spec.blocks;
  const normalBlocks = spec.blocks - extraBlocks;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let cursor = 0;
  for (let b = 0; b < spec.blocks; b += 1) {
    const sz = baseBlockSize + (b >= normalBlocks ? 1 : 0);
    const slice = data.subarray(cursor, cursor + sz);
    cursor += sz;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeRemainder(slice, spec.ecCodewordsPerBlock));
  }

  const maxBlockSize = baseBlockSize + (extraBlocks > 0 ? 1 : 0);
  const out = new Uint8Array(
    spec.dataCodewords + spec.blocks * spec.ecCodewordsPerBlock
  );
  let pos = 0;
  for (let i = 0; i < maxBlockSize; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      if (i < dataBlocks[b].length) out[pos++] = dataBlocks[b][i];
    }
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) out[pos++] = ecBlocks[b][i];
  }
  return out;
}

function computeFormatBits(mask: number): number {
  // Level L = 01
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function drawFormatInfo(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  mask: number
) {
  const bits = computeFormatBits(mask);
  const setBit = (r: number, c: number, bit: boolean) => {
    modules[r][c] = bit;
    isFunction[r][c] = true;
  };

  for (let i = 0; i <= 5; i += 1) setBit(8, i, Boolean((bits >> (14 - i)) & 1));
  setBit(8, 7, Boolean((bits >> 8) & 1));
  setBit(8, 8, Boolean((bits >> 7) & 1));
  setBit(7, 8, Boolean((bits >> 6) & 1));
  for (let i = 9; i < 15; i += 1) setBit(14 - i, 8, Boolean((bits >> (14 - i)) & 1));

  for (let i = 0; i < 8; i += 1) setBit(8, size - 1 - i, Boolean((bits >> i) & 1));
  for (let i = 8; i < 15; i += 1) setBit(size - 15 + i, 8, Boolean((bits >> i) & 1));
  setBit(size - 8, 8, true); // Dark module
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let i = 17; i >= 12; i -= 1) {
    if ((rem >> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

function drawVersionInfo(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  version: number
) {
  if (version < 7) return;
  const bits = computeVersionBits(version);
  for (let i = 0; i < 18; i += 1) {
    const dark = Boolean((bits >> i) & 1);
    const a = Math.floor(i / 3);
    const b = i % 3;
    modules[a][size - 11 + b] = dark;
    isFunction[a][size - 11 + b] = true;
    modules[size - 11 + b][a] = dark;
    isFunction[size - 11 + b][a] = true;
  }
}

/**
 * 将字符串编码为标准 QR Code 二维布尔矩阵（true = 黑格，false = 白格）。
 */
export function generateQrMatrix(text: string): boolean[][] {
  const bytes = utf8Bytes(text);
  const spec = VERSION_SPECS.find(
    (v) => bytes.length + (v.version >= 10 ? 3 : 2) <= v.dataCodewords
  );
  if (!spec) {
    throw new Error('二维码内容超出支持长度');
  }

  const { size } = spec;
  const modules: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );
  const isFunction: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = dark;
    isFunction[r][c] = true;
  };

  // 1. 定位图案（3 个角）+ 分隔白边
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        const dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (dist === 0 || dist === 1 || dist === 3);
        setFn(top + dr, left + dc, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // 2. 时序图案
  for (let i = 8; i < size - 8; i += 1) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // 3. 对齐图案
  const centers = spec.alignmentCenters;
  for (const r of centers) {
    for (const c of centers) {
      if (isFunction[r][c]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFn(r + dr, c + dc, dist === 0 || dist === 2);
        }
      }
    }
  }

  // 4. 预留格式信息区与版本信息区（V7+）
  drawFormatInfo(modules, isFunction, size, 0);
  drawVersionInfo(modules, isFunction, size, spec.version);

  // 5. 蛇形填充数据 + 纠错码字，应用 Mask 0 ((r + c) % 2 === 0)
  const codewords = buildCodewords(bytes, spec);
  const mask = 0;
  let bitIdx = 0;
  let upward = true;

  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = col - dx;
        if (isFunction[row][c]) continue;
        let dark = false;
        if (bitIdx < codewords.length * 8) {
          dark = Boolean((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1);
          bitIdx += 1;
        }
        if ((row + c) % 2 === 0) dark = !dark;
        modules[row][c] = dark;
      }
    }
    upward = !upward;
  }

  drawFormatInfo(modules, isFunction, size, mask);
  return modules;
}
