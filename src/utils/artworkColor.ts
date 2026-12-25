import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

export interface ExtractedArtworkPalette {
  /** 深沉氛围背景底色 */
  backdropTint: string;
  /** 柔光主色（用于进度条与微光高光） */
  glowColor: string;
  /** 轻透明环境光晕色 */
  auraRgba: string;
}

const DEFAULT_PALETTE: ExtractedArtworkPalette = {
  backdropTint: '#0D1B2A',
  glowColor: '#93C5FD',
  auraRgba: 'rgba(147, 197, 253, 0.22)',
};

const paletteCache = new Map<string, ExtractedArtworkPalette>();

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

function buildPaletteFromRgb(r: number, g: number, b: number): ExtractedArtworkPalette {
  const [h, s] = rgbToHsl(r, g, b);
  // 氛围底色：压低明度至 13%~17%，保留克制饱和度，确保白色大字歌词对比度清晰
  const [bgR, bgG, bgB] = hslToRgb(h, clamp(s * 0.85, 0.24, 0.56), 0.14);
  // 柔光主色：柔和提亮用于进度条与微光点缀
  const [glR, glG, glB] = hslToRgb(h, clamp(s * 1.08, 0.36, 0.78), 0.72);
  return {
    backdropTint: rgbToHex(bgR, bgG, bgB),
    glowColor: rgbToHex(glR, glG, glB),
    auraRgba: `rgba(${glR}, ${glG}, ${glB}, 0.24)`,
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
  const [r, g, b] = hslToRgb(hue, 0.48, 0.45);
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

        for (let i = 0; i < data.length; i += 4) {
          const alpha = data[i + 3];
          if (alpha < 180) continue;

          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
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

        resolve(
          buildPaletteFromRgb(
            sumR / totalWeight,
            sumG / totalWeight,
            sumB / totalWeight
          )
        );
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = uri;
  });
}

/**
 * 专辑封面自动取色 Hook：
 * 优先执行真实像素采样并缓存；若跨域或原生环境受限，则优雅回退到插件提示色或封面 URL 确定性色板。
 */
export function useArtworkPalette(
  artworkUri?: string,
  fallbackTint?: string
): ExtractedArtworkPalette {
  const initialPalette = (() => {
    if (artworkUri && paletteCache.has(artworkUri)) {
      return paletteCache.get(artworkUri)!;
    }
    if (fallbackTint) return hexToPalette(fallbackTint);
    if (artworkUri) return derivePaletteFromSeed(artworkUri);
    return DEFAULT_PALETTE;
  })();

  const [palette, setPalette] = useState<ExtractedArtworkPalette>(initialPalette);

  useEffect(() => {
    if (!artworkUri) {
      setPalette(fallbackTint ? hexToPalette(fallbackTint) : DEFAULT_PALETTE);
      return;
    }

    const cached = paletteCache.get(artworkUri);
    if (cached) {
      setPalette(cached);
      return;
    }

    // 切歌瞬间先切到兜底色，真实采样完成后再平滑交融
    const immediate = fallbackTint
      ? hexToPalette(fallbackTint)
      : derivePaletteFromSeed(artworkUri);
    setPalette(immediate);

    let active = true;
    void extractWebArtworkPalette(artworkUri).then((sampled) => {
      if (!active) return;
      const finalPalette = sampled ?? immediate;
      paletteCache.set(artworkUri, finalPalette);
      setPalette(finalPalette);
    });

    return () => {
      active = false;
    };
  }, [artworkUri, fallbackTint]);

  return palette;
}
