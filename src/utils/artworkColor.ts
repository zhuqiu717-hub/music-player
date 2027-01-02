import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import {
  extractDominantColorsFromJpeg,
  type ExtractedEdgeColors,
} from './jpegDominantColor';

export type ArtworkEdgeColors = ExtractedEdgeColors;

export interface ExtractedArtworkPalette {
  /** 浓郁氛围背景底色（高饱和，避免发灰） */
  backdropTint: string;
  /** 高饱和主色（用于进度条、流动光晕与磨砂渐变边框） */
  glowColor: string;
  /** 浓烈主色环境光晕 */
  auraRgba: string;
  /** 邻近撞色（用于双色流体渐变与磨砂玻璃层次感） */
  secondaryColor: string;
  /** 邻近撞色半透明光晕 */
  secondaryRgba: string;
  /** 专辑四向真实边缘色（用于沿对应边缘自然模糊延伸填补空白区） */
  edges: ArtworkEdgeColors;
}

const DEFAULT_EDGES: ArtworkEdgeColors = {
  top: [26, 48, 86],
  topLeft: [32, 56, 98],
  topRight: [24, 42, 78],
  bottom: [18, 28, 52],
  bottomLeft: [24, 34, 62],
  bottomRight: [16, 24, 46],
  left: [24, 44, 80],
  right: [22, 36, 68],
};

const DEFAULT_PALETTE: ExtractedArtworkPalette = {
  backdropTint: '#112B52',
  glowColor: '#4F9BFF',
  auraRgba: 'rgba(79, 155, 255, 0.56)',
  secondaryColor: '#A855F7',
  secondaryRgba: 'rgba(168, 85, 247, 0.44)',
  edges: DEFAULT_EDGES,
};

const MAX_PALETTE_CACHE = 100;
const paletteCache = new Map<string, ExtractedArtworkPalette>();
const inFlightSamplers = new Map<string, Promise<ExtractedArtworkPalette | null>>();

function getCachedPalette(uri: string): ExtractedArtworkPalette | undefined {
  const hit = paletteCache.get(uri);
  if (!hit) return undefined;
  paletteCache.delete(uri);
  paletteCache.set(uri, hit);
  return hit;
}

function setCachedPalette(uri: string, palette: ExtractedArtworkPalette): void {
  paletteCache.delete(uri);
  paletteCache.set(uri, palette);
  while (paletteCache.size > MAX_PALETTE_CACHE) {
    const oldest = paletteCache.keys().next().value;
    if (oldest === undefined) break;
    paletteCache.delete(oldest);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return [h * 360, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360 / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function buildPaletteFromRgb(
  r: number,
  g: number,
  b: number,
  secRgb?: [number, number, number],
  edges?: ArtworkEdgeColors
): ExtractedArtworkPalette {
  const [h, s] = rgbToHsl(r, g, b);
  // 真实提取的专辑主色：保持高纯度色彩感，彻底告别发灰背景
  const vividSat = s < 0.08 ? 0.12 : clamp(s * 1.45, 0.58, 0.94);
  const [bgR, bgG, bgB] = hslToRgb(h, vividSat, 0.21);
  const [glR, glG, glB] = hslToRgb(h, s < 0.08 ? 0.18 : clamp(s * 1.55, 0.68, 0.96), 0.60);

  let secR: number;
  let secG: number;
  let secB: number;
  if (secRgb) {
    const [sh, ss] = rgbToHsl(secRgb[0], secRgb[1], secRgb[2]);
    [secR, secG, secB] = hslToRgb(sh, ss < 0.08 ? 0.16 : clamp(ss * 1.45, 0.62, 0.92), 0.52);
  } else {
    [secR, secG, secB] = hslToRgb((h + 44) % 360, clamp(s * 1.45, 0.66, 0.92), 0.54);
  }

  const baseTop: [number, number, number] = [
    clamp(Math.round(r * 0.88), 0, 255),
    clamp(Math.round(g * 0.88), 0, 255),
    clamp(Math.round(b * 0.88), 0, 255),
  ];
  const baseBottom: [number, number, number] = [
    clamp(Math.round(secR * 0.72), 0, 255),
    clamp(Math.round(secG * 0.72), 0, 255),
    clamp(Math.round(secB * 0.72), 0, 255),
  ];
  const resolvedEdges: ArtworkEdgeColors = edges ?? {
    top: baseTop,
    topLeft: baseTop,
    topRight: [Math.round((baseTop[0] + secR) / 2), Math.round((baseTop[1] + secG) / 2), Math.round((baseTop[2] + secB) / 2)],
    bottom: baseBottom,
    bottomLeft: [Math.round((baseBottom[0] + bgR) / 2), Math.round((baseBottom[1] + bgG) / 2), Math.round((baseBottom[2] + bgB) / 2)],
    bottomRight: baseBottom,
    left: baseTop,
    right: baseBottom,
  };

  return {
    backdropTint: rgbToHex(bgR, bgG, bgB),
    glowColor: rgbToHex(glR, glG, glB),
    auraRgba: `rgba(${glR}, ${glG}, ${glB}, 0.58)`,
    secondaryColor: rgbToHex(secR, secG, secB),
    secondaryRgba: `rgba(${secR}, ${secG}, ${secB}, 0.46)`,
    edges: resolvedEdges,
  };
}

function hexToPalette(hex: string): ExtractedArtworkPalette {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return DEFAULT_PALETTE;
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return DEFAULT_PALETTE;
  return buildPaletteFromRgb((num >> 16) & 255, (num >> 8) & 255, num & 255);
}

/**
 * 确定性色彩派生（当原生无 Canvas 或远端图片不支持 CORS 时兜底，保证任意外接音源都有和谐专属底色）。
 */
function derivePaletteFromSeed(seed: string): ExtractedArtworkPalette {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hue = Math.abs(hash) % 360;
  const [r, g, b] = hslToRgb(hue, 0.82, 0.52);
  return buildPaletteFromRgb(r, g, b);
}

/**
 * Web 端真实像素主色提取：将专辑封面缩采样至 18x18 Canvas，按饱和度 × 明度平衡加权聚类出氛围主色。
 */
async function extractWebArtworkPalette(uri: string): Promise<ExtractedArtworkPalette | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 18;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let totalWeight = 0;
        const edgeBand = 3;
        const half = size / 2;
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
        const addEdge = (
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

        for (let i = 0; i < data.length; i += 4) {
          const alpha = data[i + 3];
          if (alpha < 180) continue;

          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const px = (i / 4) % size;
          const py = Math.floor(i / 4 / size);

          if (py >= 1 && py < 1 + edgeBand) {
            const ew = py === 1 ? 1.8 : 1;
            addEdge(edgeAcc.top, r, g, b, ew);
            addEdge(px < half ? edgeAcc.topLeft : edgeAcc.topRight, r, g, b, ew);
          }
          if (py < size - 1 && py >= size - 1 - edgeBand) {
            const ew = py === size - 2 ? 1.8 : 1;
            addEdge(edgeAcc.bottom, r, g, b, ew);
            addEdge(px < half ? edgeAcc.bottomLeft : edgeAcc.bottomRight, r, g, b, ew);
          }
          if (px >= 1 && px < 1 + edgeBand) addEdge(edgeAcc.left, r, g, b, px === 1 ? 1.8 : 1);
          if (px < size - 1 && px >= size - 1 - edgeBand) addEdge(edgeAcc.right, r, g, b, px === size - 2 ? 1.8 : 1);

          const [, sat, lum] = rgbToHsl(r, g, b);

          // 过滤过曝纯白与死黑，优先挑选有色彩氛围的中高饱和度像素
          if (lum < 0.08 || lum > 0.92) continue;
          const lumScore = 1 - Math.abs(lum - 0.48) * 1.4;
          const weight = Math.max(0.08, (0.25 + sat * 1.8) * Math.max(0.15, lumScore));

          sumR += r * weight;
          sumG += g * weight;
          sumB += b * weight;
          totalWeight += weight;
        }

        if (totalWeight <= 0) {
          resolve(null);
          return;
        }

        const avgRgb: [number, number, number] = [
          Math.round(sumR / totalWeight),
          Math.round(sumG / totalWeight),
          Math.round(sumB / totalWeight),
        ];
        const resolveE = (
          acc: { r: number; g: number; b: number; w: number },
          fb: [number, number, number]
        ): [number, number, number] =>
          acc.w > 0
            ? [
                clamp(Math.round(acc.r / acc.w), 0, 255),
                clamp(Math.round(acc.g / acc.w), 0, 255),
                clamp(Math.round(acc.b / acc.w), 0, 255),
              ]
            : fb;
        const topE = resolveE(edgeAcc.top, avgRgb);
        const botE = resolveE(edgeAcc.bottom, avgRgb);
        const edges: ArtworkEdgeColors = {
          top: topE,
          topLeft: resolveE(edgeAcc.topLeft, topE),
          topRight: resolveE(edgeAcc.topRight, topE),
          bottom: botE,
          bottomLeft: resolveE(edgeAcc.bottomLeft, botE),
          bottomRight: resolveE(edgeAcc.bottomRight, botE),
          left: resolveE(edgeAcc.left, avgRgb),
          right: resolveE(edgeAcc.right, avgRgb),
        };

        resolve(
          buildPaletteFromRgb(avgRgb[0], avgRgb[1], avgRgb[2], undefined, edges)
        );
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = uri;
  });
}

/** 将远程专辑封面 URL 转为小尺寸缩略图，仅需几 KB 即可极速完成真实像素取色 */
function toSamplingThumbnailUrl(uri: string): string {
  // QQ 音乐封面：统一降采样至 R150x150，仅需数 KB
  if (uri.includes('y.gtimg.cn/music/photo_new/')) {
    return uri.replace(/R\d+x\d+[A-Z]\d+/i, (match) =>
      match.replace(/R\d+x\d+/i, 'R150x150')
    );
  }
  // 网易云封面：覆盖已有 param 或追加 ?param=120y120
  if (uri.includes('music.126.net')) {
    if (/param=\d+y\d+/i.test(uri)) {
      return uri.replace(/param=\d+y\d+/i, 'param=120y120');
    }
    return `${uri}${uri.includes('?') ? '&' : '?'}param=120y120`;
  }
  return uri;
}

const MAX_NATIVE_IMAGE_BYTES = 1024 * 1024; // 1MB 安全上限，避免下载超大封面

function decodeBase64ToBytes(b64: string): Uint8Array | null {
  try {
    const clean = b64.replace(/\s+/g, '');
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const len = clean.length;
    if (len === 0) return null;
    const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
    const out = new Uint8Array((len * 3) / 4 - pad);
    let p = 0;
    for (let i = 0; i < len; i += 4) {
      const n0 = chars.indexOf(clean[i]);
      const n1 = chars.indexOf(clean[i + 1]);
      const n2 = clean[i + 2] === '=' ? 0 : chars.indexOf(clean[i + 2]);
      const n3 = clean[i + 3] === '=' ? 0 : chars.indexOf(clean[i + 3]);
      if (n0 < 0 || n1 < 0 || n2 < 0 || n3 < 0) return null;
      const trip = (n0 << 18) | (n1 << 12) | (n2 << 6) | n3;
      if (p < out.length) out[p++] = (trip >> 16) & 255;
      if (p < out.length) out[p++] = (trip >> 8) & 255;
      if (p < out.length) out[p++] = trip & 255;
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * 原生端（Android/iOS）真实 JPEG 像素取色：
 * 拉取封面缩略图字节（含超时与体积保护），直接解码 JPEG 8x8 块 DC 直流分量，提取真实专辑主色与辅色。
 */
async function extractNativeJpegPalette(uri: string): Promise<ExtractedArtworkPalette | null> {
  // 支持本地内嵌 data:image/jpeg;base64 封面
  if (/^data:image\/jpe?g;base64,/i.test(uri)) {
    const raw = decodeBase64ToBytes(uri.slice(uri.indexOf(',') + 1));
    if (!raw || raw.length > MAX_NATIVE_IMAGE_BYTES) return null;
    const extracted = extractDominantColorsFromJpeg(raw);
    if (!extracted) return null;
    return buildPaletteFromRgb(
      extracted.primary[0],
      extracted.primary[1],
      extracted.primary[2],
      extracted.secondary,
      extracted.edges
    );
  }

  if (!/^https?:\/\//i.test(uri) && !/^file:\/\//i.test(uri)) return null;

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
  try {
    const sampleUrl = /^https?:\/\//i.test(uri) ? toSamplingThumbnailUrl(uri) : uri;
    const headers: Record<string, string> = {};
    if (sampleUrl.includes('music.126.net')) {
      headers.Referer = 'https://music.163.com/';
    } else if (sampleUrl.includes('gtimg.cn') || sampleUrl.includes('y.qq.com')) {
      headers.Referer = 'https://y.qq.com/';
    }
    const res = await fetch(sampleUrl, {
      headers,
      signal: controller ? controller.signal : undefined,
    });
    if (!res.ok) return null;
    const contentLen = Number(res.headers?.get?.('content-length') ?? 0);
    if (contentLen > MAX_NATIVE_IMAGE_BYTES) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_NATIVE_IMAGE_BYTES) return null;
    const extracted = extractDominantColorsFromJpeg(new Uint8Array(buf));
    if (!extracted) return null;
    return buildPaletteFromRgb(
      extracted.primary[0],
      extracted.primary[1],
      extracted.primary[2],
      extracted.secondary,
      extracted.edges
    );
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const MAX_CONCURRENT_SAMPLERS = 2;
let activeSamplerCount = 0;
const samplerWaitQueue: Array<() => void> = [];

function runWithSamplerSlot<T>(taskFn: () => Promise<T>): Promise<T> {
  const execute = () => {
    activeSamplerCount += 1;
    return taskFn().finally(() => {
      activeSamplerCount = Math.max(0, activeSamplerCount - 1);
      const next = samplerWaitQueue.shift();
      if (next) next();
    });
  };

  if (activeSamplerCount < MAX_CONCURRENT_SAMPLERS) {
    return execute();
  }
  return new Promise<T>((resolve, reject) => {
    samplerWaitQueue.push(() => {
      execute().then(resolve, reject);
    });
  });
}

function getOrSamplePalette(uri: string): Promise<ExtractedArtworkPalette | null> {
  const existing = inFlightSamplers.get(uri);
  if (existing) return existing;

  const task = runWithSamplerSlot(() =>
    Platform.OS === 'web'
      ? extractWebArtworkPalette(uri)
      : extractNativeJpegPalette(uri)
  ).then((sampled) => {
    // 仅缓存真实提取成功的色板，避免瞬时断网把兜底色永久锁死
    if (sampled) {
      setCachedPalette(uri, sampled);
    }
    return sampled;
  }).finally(() => {
    inFlightSamplers.delete(uri);
  });

  inFlightSamplers.set(uri, task);
  return task;
}

export interface UseArtworkPaletteOptions {
  /** 未命中缓存时的采样防抖延时（毫秒），默认 150ms；转场动画期可设为 440ms 避免抢占 JS 线程 */
  deferMs?: number;
}

/**
 * 专辑封面自动取色 Hook：
 * - Web 端走 Canvas 像素采样；
 * - Android / iOS 原生端走纯 TS Baseline/Progressive JPEG 真实像素 DC 分量聚类；
 * - 内置 LRU 缓存（上限 100）与并发请求去重。
 */
export function useArtworkPalette(
  artworkUri?: string,
  fallbackTint?: string,
  options?: UseArtworkPaletteOptions
): ExtractedArtworkPalette {
  const initialPalette = (() => {
    if (artworkUri) {
      const cached = getCachedPalette(artworkUri);
      if (cached) return cached;
    }
    if (fallbackTint) return hexToPalette(fallbackTint);
    if (artworkUri) return derivePaletteFromSeed(artworkUri);
    return DEFAULT_PALETTE;
  })();

  const [palette, setPalette] = useState<ExtractedArtworkPalette>(initialPalette);
  const lastTargetKeyRef = useRef<string>(`${artworkUri ?? ''}::${fallbackTint ?? ''}`);
  const deferMs = Math.max(0, options?.deferMs ?? 150);

  useEffect(() => {
    const targetKey = `${artworkUri ?? ''}::${fallbackTint ?? ''}`;
    const targetChanged = targetKey !== lastTargetKeyRef.current;
    lastTargetKeyRef.current = targetKey;

    if (!artworkUri) {
      if (targetChanged) {
        setPalette(fallbackTint ? hexToPalette(fallbackTint) : DEFAULT_PALETTE);
      }
      return;
    }

    const cached = getCachedPalette(artworkUri);
    if (cached) {
      setPalette(cached);
      return;
    }

    // 仅在曲目/兜底色真正变化时先切到兜底色，避免单纯 deferMs 变更引发多余重绘
    if (targetChanged) {
      const immediate = fallbackTint
        ? hexToPalette(fallbackTint)
        : derivePaletteFromSeed(artworkUri);
      setPalette(immediate);
    }

    let active = true;
    const debounceTimer = setTimeout(() => {
      if (!active) return;
      void getOrSamplePalette(artworkUri).then((sampled) => {
        if (!active || !sampled) return;
        setPalette(sampled);
      });
    }, deferMs);

    return () => {
      active = false;
      clearTimeout(debounceTimer);
    };
  }, [artworkUri, fallbackTint, deferMs]);

  return palette;
}
