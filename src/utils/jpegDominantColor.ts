/**
 * 零依赖纯 TypeScript Baseline JPEG 真实主色提取器（兼容 React Native Hermes / Node / Web）：
 * 直接解码 JPEG 字节流中每个 8x8 MCU 块的 Y/Cb/Cr DC 直流分量（即每块精确平均色），
 * 无需完整 IDCT 与原生 Canvas，几毫秒内即可从真实专辑封面中聚类出主色与辅色。
 */

interface HuffmanTable {
  bits: Uint8Array;
  vals: Uint8Array;
  minCode: Int32Array;
  maxCode: Int32Array;
  valPtr: Int32Array;
  /** 8-bit 快速查表：高 8 位存放码长(1..8)，低 8 位存放符号值；0 表示码长 > 8 需走慢路径 */
  fastLookup: Int16Array;
}

interface FrameComponent {
  id: number;
  h: number;
  v: number;
  tq: number;
  dcTableId: number;
  acTableId: number;
  pred: number;
}

export interface ExtractedEdgeColors {
  top: [number, number, number];
  topLeft: [number, number, number];
  topRight: [number, number, number];
  bottom: [number, number, number];
  bottomLeft: [number, number, number];
  bottomRight: [number, number, number];
  left: [number, number, number];
  right: [number, number, number];
}

export interface ExtractedRgbPair {
  primary: [number, number, number];
  secondary: [number, number, number];
  edges?: ExtractedEdgeColors;
}

function buildHuffmanTable(bits: Uint8Array, vals: Uint8Array): HuffmanTable {
  const minCode = new Int32Array(17);
  const maxCode = new Int32Array(17);
  const valPtr = new Int32Array(17);
  const fastLookup = new Int16Array(256);
  let code = 0;
  let k = 0;

  for (let l = 1; l <= 16; l += 1) {
    const count = bits[l];
    if (count === 0) {
      maxCode[l] = -1;
    } else {
      valPtr[l] = k;
      minCode[l] = code;
      if (l <= 8) {
        const shift = 8 - l;
        for (let i = 0; i < count; i += 1) {
          const val = vals[k + i] ?? 0;
          const entry = (l << 8) | val;
          const prefixStart = (code + i) << shift;
          const prefixEnd = prefixStart + (1 << shift);
          for (let p = prefixStart; p < prefixEnd; p += 1) {
            fastLookup[p] = entry;
          }
        }
      }
      code += count - 1;
      maxCode[l] = code;
      code += 1;
      k += count;
    }
    code <<= 1;
  }

  return { bits, vals, minCode, maxCode, valPtr, fastLookup };
}

class BitReader {
  private pos: number;
  private bitBuf = 0;
  private bitLen = 0;
  public eof = false;
  public hitRestart = false;

  constructor(private readonly data: Uint8Array, startOffset: number) {
    this.pos = startOffset;
  }

  alignAndResetRestart(): void {
    this.bitBuf = 0;
    this.bitLen = 0;
    this.hitRestart = false;
  }

  private fillByte(): void {
    if (this.pos >= this.data.length) {
      this.eof = true;
      this.bitBuf = (this.bitBuf << 8) & 0xffffffff;
      this.bitLen += 8;
      return;
    }
    const b = this.data[this.pos++];
    if (b === 0xff) {
      if (this.pos < this.data.length) {
        const next = this.data[this.pos];
        if (next === 0x00) {
          this.pos += 1; // byte stuffing
        } else if (next >= 0xd0 && next <= 0xd7) {
          // RST marker：标记重启并由调用方字节对齐 + 复位 DC 预测值
          this.pos += 1;
          this.hitRestart = true;
          this.eof = false;
          this.bitBuf = (this.bitBuf << 8) & 0xffffffff;
          this.bitLen += 8;
          return;
        } else {
          this.eof = true;
          this.bitBuf = (this.bitBuf << 8) & 0xffffffff;
          this.bitLen += 8;
          return;
        }
      }
    }
    this.bitBuf = ((this.bitBuf << 8) | b) >>> 0;
    this.bitLen += 8;
  }

  skipRestartMarker(): void {
    this.bitBuf = 0;
    this.bitLen = 0;
    this.hitRestart = false;
    while (this.pos + 1 < this.data.length) {
      if (this.data[this.pos] === 0xff) {
        const next = this.data[this.pos + 1];
        if (next >= 0xd0 && next <= 0xd7) {
          this.pos += 2;
          return;
        }
      }
      this.pos += 1;
    }
  }

  readBits(n: number): number {
    if (n === 0) return 0;
    while (this.bitLen < n) {
      this.fillByte();
      if (this.eof && this.bitLen < n) return 0;
    }
    this.bitLen -= n;
    return (this.bitBuf >>> this.bitLen) & ((1 << n) - 1);
  }

  decodeHuffman(table: HuffmanTable): number {
    while (this.bitLen < 8 && !this.eof && !this.hitRestart) {
      this.fillByte();
    }
    if (this.bitLen >= 8) {
      const peek = (this.bitBuf >>> (this.bitLen - 8)) & 0xff;
      const fast = table.fastLookup[peek];
      if (fast > 0) {
        const len = fast >> 8;
        this.bitLen -= len;
        return fast & 0xff;
      }
    }
    let code = 0;
    for (let l = 1; l <= 16; l += 1) {
      code = (code << 1) | this.readBits(1);
      if (table.maxCode[l] >= 0 && code <= table.maxCode[l]) {
        const idx = table.valPtr[l] + (code - table.minCode[l]);
        return table.vals[idx] ?? 0;
      }
    }
    return 0;
  }

  receiveExtend(bits: number): number {
    if (bits === 0) return 0;
    const v = this.readBits(bits);
    const threshold = 1 << (bits - 1);
    return v < threshold ? v - ((1 << bits) - 1) : v;
  }
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function ycbcrToRgb(y: number, cb: number, cr: number): [number, number, number] {
  const r = y + 1.402 * (cr - 128);
  const g = y - 0.344136 * (cb - 128) - 0.714136 * (cr - 128);
  const b = y + 1.772 * (cb - 128);
  return [clampByte(r), clampByte(g), clampByte(b)];
}

function rgbSaturationAndLum(r: number, g: number, b: number): [number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  return [s, l];
}

function rgbHue(r: number, g: number, b: number): number {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  if (max === min) return 0;
  const d = max - min;
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return (h * 60) % 360;
}

/**
 * 从 Baseline JPEG 字节流提取真实主色与辅色（按 12 个色相桶加权聚类，高饱和真实像素优先）。
 */
export function extractDominantColorsFromJpeg(bytes: Uint8Array): ExtractedRgbPair | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }

  const quantDc = new Int32Array(4).fill(16);
  const dcTables: Array<HuffmanTable | null> = [null, null, null, null];
  const acTables: Array<HuffmanTable | null> = [null, null, null, null];
  let components: FrameComponent[] = [];
  let scanOrder: FrameComponent[] = [];
  let width = 0;
  let height = 0;
  let maxH = 1;
  let maxV = 1;
  let restartInterval = 0;
  let isProgressive = false;
  let ss = 0;
  let se = 63;
  let sosOffset = -1;

  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) break;
    const marker = bytes[offset++];

    if (marker === 0xd9) break; // EOI
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) break;

    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2) break;
    const segStart = offset + 2;
    const segEnd = offset + segLen;
    if (segEnd > bytes.length) break;

    if (marker === 0xdd) {
      // DRI: 定义重启间隔（Restart Interval）
      if (segStart + 2 <= segEnd) {
        restartInterval = (bytes[segStart] << 8) | bytes[segStart + 1];
      }
    } else if (marker === 0xdb) {
      // DQT: 仅需每张量化表的第 0 项（DC 量化因子）
      let p = segStart;
      while (p < segEnd) {
        const info = bytes[p++];
        const precision = (info >> 4) & 0x0f;
        const tq = info & 0x0f;
        if (precision === 0) {
          if (tq < 4 && p < segEnd) quantDc[tq] = bytes[p];
          p += 64;
        } else {
          if (tq < 4 && p + 1 < segEnd) quantDc[tq] = (bytes[p] << 8) | bytes[p + 1];
          p += 128;
        }
      }
    } else if (marker === 0xc4) {
      // DHT
      let p = segStart;
      while (p + 17 <= segEnd) {
        const info = bytes[p++];
        const tc = (info >> 4) & 0x0f; // 0 = DC, 1 = AC
        const th = info & 0x0f;
        const bits = new Uint8Array(17);
        let total = 0;
        for (let i = 1; i <= 16; i += 1) {
          bits[i] = bytes[p++];
          total += bits[i];
        }
        if (p + total > segEnd) break;
        const vals = bytes.subarray(p, p + total);
        p += total;
        const table = buildHuffmanTable(bits, vals);
        if (tc === 0 && th < 4) dcTables[th] = table;
        if (tc === 1 && th < 4) acTables[th] = table;
      }
    } else if (marker === 0xc0 || marker === 0xc2) {
      // SOF0 (Baseline DCT) 与 SOF2 (Progressive DCT 首轮 DC 扫描)
      if (segStart + 6 > segEnd) return null;
      isProgressive = marker === 0xc2;
      height = (bytes[segStart + 1] << 8) | bytes[segStart + 2];
      width = (bytes[segStart + 3] << 8) | bytes[segStart + 4];
      const numComp = bytes[segStart + 5];
      if (numComp < 1 || segStart + 6 + numComp * 3 > segEnd) return null;
      components = [];
      maxH = 1;
      maxV = 1;
      for (let i = 0; i < numComp; i += 1) {
        const base = segStart + 6 + i * 3;
        const id = bytes[base];
        const hv = bytes[base + 1];
        const h = (hv >> 4) & 0x0f;
        const v = hv & 0x0f;
        const tq = bytes[base + 2];
        if (h < 1 || v < 1) return null;
        maxH = Math.max(maxH, h);
        maxV = Math.max(maxV, v);
        components.push({ id, h, v, tq, dcTableId: 0, acTableId: 0, pred: 0 });
      }
    } else if (marker === 0xda) {
      // SOS
      if (segStart + 1 > segEnd) return null;
      const ns = bytes[segStart];
      if (ns < 1 || segStart + 1 + ns * 2 + 3 > segEnd) return null;
      scanOrder = [];
      for (let i = 0; i < ns; i += 1) {
        const cs = bytes[segStart + 1 + i * 2];
        const tdta = bytes[segStart + 2 + i * 2];
        const comp = components.find((c) => c.id === cs);
        if (comp) {
          comp.dcTableId = (tdta >> 4) & 0x0f;
          comp.acTableId = tdta & 0x0f;
          scanOrder.push(comp);
        }
      }
      ss = bytes[segStart + 1 + ns * 2];
      se = bytes[segStart + 1 + ns * 2 + 1];
      sosOffset = segEnd;
      break;
    }

    offset = segEnd;
  }

  if (
    sosOffset < 0 ||
    scanOrder.length < 1 ||
    width <= 0 ||
    height <= 0 ||
    (isProgressive && (ss !== 0 || se !== 0))
  ) {
    return null;
  }

  const mcuW = maxH * 8;
  const mcuH = maxV * 8;
  const mcuCols = Math.max(1, Math.ceil(width / mcuW));
  const mcuRows = Math.max(1, Math.ceil(height / mcuH));
  const totalMcus = mcuCols * mcuRows;
  const maxMcusToRead = Math.min(totalMcus, 1600);
  const sampleStride = totalMcus > maxMcusToRead ? Math.ceil(totalMcus / maxMcusToRead) : 1;
  const edgeBandX = Math.max(1, Math.ceil(mcuCols * 0.18));
  const edgeBandY = Math.max(1, Math.ceil(mcuRows * 0.18));
  // 跳过可能存在专辑黑边/扫描边框的最外 1 格（大网格时）
  const skipRimX = mcuCols >= 6 ? 1 : 0;
  const skipRimY = mcuRows >= 6 ? 1 : 0;
  const halfCols = mcuCols / 2;

  const reader = new BitReader(bytes, sosOffset);
  // 12 个色相桶（每 30° 一桶）+ 1 个低饱和中性桶
  const buckets = Array.from({ length: 13 }, () => ({
    r: 0,
    g: 0,
    b: 0,
    w: 0,
  }));

  // 四向边缘（含上下左右四角细分）真实颜色累加器
  const edgeAcc = {
    top: { r: 0, g: 0, b: 0, w: 0 },
    topLeft: { r: 0, g: 0, b: 0, w: 0 },
    topRight: { r: 0, g: 0, b: 0, w: 0 },
    bottom: { r: 0, g: 0, b: 0, w: 0 },
    bottomLeft: { r: 0, g: 0, b: 0, w: 0 },
    bottomRight: { r: 0, g: 0, b: 0, w: 0 },
    left: { r: 0, g: 0, b: 0, w: 0 },
    right: { r: 0, g: 0, b: 0, w: 0 },
  };
  const addEdgeSample = (
    acc: { r: number; g: number; b: number; w: number },
    rr: number,
    gg: number,
    bb: number,
    ww: number
  ) => {
    acc.r += rr * ww;
    acc.g += gg * ww;
    acc.b += bb * ww;
    acc.w += ww;
  };

  const mcuLimit = Math.min(totalMcus, maxMcusToRead * sampleStride);
  for (let mcu = 0; mcu < mcuLimit; mcu += 1) {
    if (reader.eof) break;

    // 到达重启间隔时严格字节对齐并复位各分量 DC 预测值
    if (restartInterval > 0 && mcu > 0 && mcu % restartInterval === 0) {
      if (reader.hitRestart) {
        reader.alignAndResetRestart();
      } else {
        reader.skipRestartMarker();
      }
      for (const comp of scanOrder) comp.pred = 0;
    }

    let ySum = 0;
    let yCnt = 0;
    let cbSum = 0;
    let cbCnt = 0;
    let crSum = 0;
    let crCnt = 0;

    for (let ci = 0; ci < scanOrder.length; ci += 1) {
      const comp = scanOrder[ci];
      const dcTable = dcTables[comp.dcTableId];
      const acTable = isProgressive ? null : acTables[comp.acTableId];
      if (!dcTable || (!isProgressive && !acTable)) return null;
      const q0 = quantDc[comp.tq] || 16;
      const compRole = components.indexOf(comp);

      const blocks = comp.h * comp.v;
      for (let bi = 0; bi < blocks; bi += 1) {
        const s = reader.decodeHuffman(dcTable);
        const diff = reader.receiveExtend(s);
        comp.pred += diff;

        if (acTable) {
          // 快速跳过 63 个 AC 系数（无需存储与 IDCT）
          let k = 1;
          while (k < 64) {
            const rs = reader.decodeHuffman(acTable);
            if (rs === 0) break; // EOB
            const run = (rs >> 4) & 0x0f;
            const size = rs & 0x0f;
            if (size === 0) {
              if (run === 15) k += 16;
              else break;
            } else {
              k += run + 1;
              reader.readBits(size);
            }
          }
        }

        // DC 系数除以 8 即该 8x8 块的精确均值偏移（+128）
        const mean = clampByte(comp.pred * q0 * 0.125 + 128);
        if (compRole === 0) {
          ySum += mean;
          yCnt += 1;
        } else if (compRole === 1) {
          cbSum += mean;
          cbCnt += 1;
        } else if (compRole === 2) {
          crSum += mean;
          crCnt += 1;
        }
      }
    }

    // 超大图按步长抽样入桶，避免仅采样顶部一小条产生色偏
    if (sampleStride > 1 && mcu % sampleStride !== 0) continue;

    const yAvg = yCnt > 0 ? ySum / yCnt : 128;
    const cbVal = cbCnt > 0 ? cbSum / cbCnt : 128;
    const crVal = crCnt > 0 ? crSum / crCnt : 128;
    const [r, g, b] = ycbcrToRgb(yAvg, cbVal, crVal);

    // 采集四向真实边缘色（跳过最外 1 格防专辑自带黑边干扰）
    const col = mcu % mcuCols;
    const row = Math.floor(mcu / mcuCols);
    if (row >= skipRimY && row < skipRimY + edgeBandY) {
      const ew = row === skipRimY ? 1.8 : 1.0;
      addEdgeSample(edgeAcc.top, r, g, b, ew);
      addEdgeSample(col < halfCols ? edgeAcc.topLeft : edgeAcc.topRight, r, g, b, ew);
    }
    if (row < mcuRows - skipRimY && row >= mcuRows - skipRimY - edgeBandY) {
      const ew = row === mcuRows - skipRimY - 1 ? 1.8 : 1.0;
      addEdgeSample(edgeAcc.bottom, r, g, b, ew);
      addEdgeSample(col < halfCols ? edgeAcc.bottomLeft : edgeAcc.bottomRight, r, g, b, ew);
    }
    if (col >= skipRimX && col < skipRimX + edgeBandX) {
      const ew = col === skipRimX ? 1.8 : 1.0;
      addEdgeSample(edgeAcc.left, r, g, b, ew);
    }
    if (col < mcuCols - skipRimX && col >= mcuCols - skipRimX - edgeBandX) {
      const ew = col === mcuCols - skipRimX - 1 ? 1.8 : 1.0;
      addEdgeSample(edgeAcc.right, r, g, b, ew);
    }

    const [sat, lum] = rgbSaturationAndLum(r, g, b);

    // 过滤纯白/纯黑噪点
    if (lum < 0.05 || lum > 0.96) continue;
    const lumScore = 1 - Math.abs(lum - 0.48) * 1.25;
    const weight = Math.max(0.05, (0.15 + sat * sat * 3.2) * Math.max(0.15, lumScore));

    const bucketIdx = sat < 0.14 ? 12 : Math.floor(rgbHue(r, g, b) / 30) % 12;
    buckets[bucketIdx].r += r * weight;
    buckets[bucketIdx].g += g * weight;
    buckets[bucketIdx].b += b * weight;
    buckets[bucketIdx].w += weight;
  }

  // 优先选色彩鲜明的桶（0..11），仅全图黑白灰时才用中性桶（12）
  const chromatic = buckets
    .slice(0, 12)
    .map((b, idx) => ({ ...b, idx }))
    .filter((b) => b.w > 0)
    .sort((a, b) => b.w - a.w);

  const resolveEdge = (
    acc: { r: number; g: number; b: number; w: number },
    fallback: [number, number, number]
  ): [number, number, number] =>
    acc.w > 0
      ? [
          clampByte(acc.r / acc.w),
          clampByte(acc.g / acc.w),
          clampByte(acc.b / acc.w),
        ]
      : fallback;

  const buildEdges = (fallback: [number, number, number]): ExtractedEdgeColors => {
    const top = resolveEdge(edgeAcc.top, fallback);
    const bottom = resolveEdge(edgeAcc.bottom, fallback);
    const left = resolveEdge(edgeAcc.left, fallback);
    const right = resolveEdge(edgeAcc.right, fallback);
    return {
      top,
      topLeft: resolveEdge(edgeAcc.topLeft, top),
      topRight: resolveEdge(edgeAcc.topRight, top),
      bottom,
      bottomLeft: resolveEdge(edgeAcc.bottomLeft, bottom),
      bottomRight: resolveEdge(edgeAcc.bottomRight, bottom),
      left,
      right,
    };
  };

  if (chromatic.length === 0) {
    const neutral = buckets[12];
    if (neutral.w <= 0) return null;
    const avg: [number, number, number] = [
      Math.round(neutral.r / neutral.w),
      Math.round(neutral.g / neutral.w),
      Math.round(neutral.b / neutral.w),
    ];
    return { primary: avg, secondary: avg, edges: buildEdges(avg) };
  }

  const top = chromatic[0];
  const primary: [number, number, number] = [
    Math.round(top.r / top.w),
    Math.round(top.g / top.w),
    Math.round(top.b / top.w),
  ];

  // 找一个与主色色相拉开距离（>= 60°）且权重最高的真实辅色
  const alt =
    chromatic.find((c) => {
      const dist = Math.abs(c.idx - top.idx);
      const circularDist = Math.min(dist, 12 - dist);
      return circularDist >= 2;
    }) ?? chromatic[1];

  const secondary: [number, number, number] = alt
    ? [
        Math.round(alt.r / alt.w),
        Math.round(alt.g / alt.w),
        Math.round(alt.b / alt.w),
      ]
    : primary;

  return { primary, secondary, edges: buildEdges(primary) };
}
