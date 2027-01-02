import type { AlbumWallItem } from '@/data/albumWallCovers';

export type WallSpeedKey = 'slow' | 'normal' | 'fast';

export interface WallSpeedMode {
  key: WallSpeedKey;
  label: string;
  /** 单张专辑封面完整经过自身宽度的秒数（恒定像素速度基准） */
  secPerCard: number;
}

export const WALL_SPEED_MODES: readonly WallSpeedMode[] = [
  { key: 'slow', label: '漫游', secPerCard: 4.5 },
  { key: 'normal', label: '标准', secPerCard: 2.8 },
  { key: 'fast', label: '流光', secPerCard: 1.7 },
] as const;

export const WALL_TILT_SPEC = {
  perspective: 1000,
  flatRotateZDeg: 0,
  flatRotateXDeg: 0,
  flatScale: 1,
  tiltedRotateZDeg: -6,
  tiltedRotateXDeg: 9,
  phonePortraitTiltedScale: 1.18,
  wideTiltedScale: 1.16,
  transitionDurationMs: 550,
  easingBezier: [0.22, 1, 0.36, 1] as const,
} as const;

export type WallCoverSizeKey = 'xs' | 'sm' | 'md' | 'lg';

export interface WallCoverSizeMode {
  key: WallCoverSizeKey;
  label: string;
  /** 相对于标准尺寸的行数倍率：行数越多，单张封面越小巧密集 */
  rowScale: number;
  /** 间距与圆角缩放比例，小封面时收紧缝隙更精致 */
  gapScale: number;
  /** 单张封面最小边长（dp） */
  minTileSize: number;
}

export const WALL_COVER_SIZE_MODES: readonly WallCoverSizeMode[] = [
  { key: 'xs', label: '微缩', rowScale: 1.75, gapScale: 0.72, minTileSize: 52 },
  { key: 'sm', label: '精致', rowScale: 1.35, gapScale: 0.86, minTileSize: 64 },
  { key: 'md', label: '标准', rowScale: 1.0, gapScale: 1.0, minTileSize: 76 },
  { key: 'lg', label: '大图', rowScale: 0.78, gapScale: 1.12, minTileSize: 96 },
] as const;

export function getWallCoverSizeMode(
  key?: WallCoverSizeKey
): WallCoverSizeMode {
  return (
    WALL_COVER_SIZE_MODES.find((m) => m.key === key) ?? WALL_COVER_SIZE_MODES[2]
  );
}

export interface WallLayoutMetrics {
  coverSize: WallCoverSizeKey;
  isPhonePortrait: boolean;
  isTabletLike: boolean;
  /** 向屏幕四周各外扩的比例（手机竖屏 9%，平板/横屏 8%） */
  bleedRatio: number;
  bleedX: number;
  bleedY: number;
  expandedWidth: number;
  expandedHeight: number;
  rowCount: number;
  rowGap: number;
  itemGap: number;
  tileSize: number;
  tileRadius: number;
  tiltedScale: number;
  maxCardsPerRow: number;
  minCardsPerRow: number;
}

/**
 * 计算全出血动态专辑墙布局参数：
 * - 支持四档封面尺寸（微缩 / 精致 / 标准 / 大图），通过调节行数、间距与圆角保证全出血零露边；
 * - 手机竖屏标准档向四周外扩 9%（8%~10%），排 6~7 行铺满全屏，行距 9dp、行内间距 11dp、圆角 11dp；
 * - 切换平铺 / 微倾时行数与封面尺寸保持恒定，仅驱动外层 3D transform 平滑过渡，零重建闪烁。
 */
export function computeWallMetrics(
  viewportWidth: number,
  viewportHeight: number,
  coverSize: WallCoverSizeKey = 'md'
): WallLayoutMetrics {
  const safeW = Math.max(320, Math.round(viewportWidth));
  const safeH = Math.max(320, Math.round(viewportHeight));
  const isLandscape = safeW > safeH;
  const shortSide = Math.min(safeW, safeH);
  const isTabletLike = shortSide >= 600;
  const isPhonePortrait = !isTabletLike && !isLandscape;
  const sizeMode = getWallCoverSizeMode(coverSize);

  const bleedRatio = isPhonePortrait ? 0.09 : 0.08;
  const bleedX = Math.ceil(safeW * bleedRatio);
  const bleedY = Math.ceil(safeH * bleedRatio);
  const expandedWidth = safeW + bleedX * 2;
  const expandedHeight = safeH + bleedY * 2;

  const baseRowGap = isPhonePortrait ? 9 : 10;
  const baseItemGap = isPhonePortrait ? 11 : 12;
  const baseTileRadius = isPhonePortrait ? 11 : 12;

  const rowGap = Math.max(5, Math.round(baseRowGap * sizeMode.gapScale));
  const itemGap = Math.max(6, Math.round(baseItemGap * sizeMode.gapScale));
  const tileRadius = Math.max(7, Math.round(baseTileRadius * sizeMode.gapScale));

  let baseRowCount: number;
  if (isPhonePortrait) {
    // 手机竖屏标准档固定 6~7 行铺满全出血高度
    baseRowCount = safeH >= 800 ? 7 : 6;
  } else if (isTabletLike) {
    // 平板竖屏高度更大，标准档用 8 行避免单张封面过大；平板横屏 6 行
    baseRowCount = isLandscape ? 6 : 8;
  } else {
    baseRowCount = 4;
  }

  const maxRows = isTabletLike ? 13 : isPhonePortrait ? 12 : 7;
  const rowCount = Math.max(
    3,
    Math.min(maxRows, Math.round(baseRowCount * sizeMode.rowScale))
  );

  const tileSize = Math.max(
    sizeMode.minTileSize,
    Math.ceil((expandedHeight - (rowCount - 1) * rowGap) / rowCount)
  );

  const tiltedScale = isPhonePortrait
    ? WALL_TILT_SPEC.phonePortraitTiltedScale
    : WALL_TILT_SPEC.wideTiltedScale;

  // 标准档手机单行上限 26 张（24~30 张）；微缩密集档适度收紧单行上限控总节点数，同时保证无缝衔接
  const baseMaxCards = isTabletLike ? 28 : 26;
  const minForViewport = Math.ceil((expandedWidth * 1.15) / (tileSize + itemGap));
  const softCap = rowCount >= 11 ? (isTabletLike ? 24 : 22) : baseMaxCards;
  const maxCardsPerRow = Math.max(softCap, minForViewport);
  // 至少 10 张且单周期宽度不小于溢出视口宽度 1.15 倍，确保无缝衔接
  const minCardsPerRow = Math.min(maxCardsPerRow, Math.max(10, minForViewport));

  return {
    coverSize: sizeMode.key,
    isPhonePortrait,
    isTabletLike,
    bleedRatio,
    bleedX,
    bleedY,
    expandedWidth,
    expandedHeight,
    rowCount,
    rowGap,
    itemGap,
    tileSize,
    tileRadius,
    tiltedScale,
    maxCardsPerRow,
    minCardsPerRow,
  };
}

/**
 * 构建多行封面数组：
 * - 光谱模式按行顺序切片，让各行依次呈现连续主色相过渡；
 * - 常规/最近常听模式按行交错分布，保证视觉丰富度；
 * - 单行超出 maxCardsPerRow 时均匀步长采样封顶；不足 minCardsPerRow（>=10）时循环补齐。
 */
export function buildWallRows(
  covers: AlbumWallItem[],
  rowCount: number,
  maxCardsPerRow: number,
  minCardsPerRow: number,
  sequentialSlice: boolean
): AlbumWallItem[][] {
  if (covers.length === 0 || rowCount <= 0) {
    return [];
  }

  const buckets: AlbumWallItem[][] = Array.from({ length: rowCount }, () => []);

  if (sequentialSlice) {
    const chunkSize = Math.max(1, Math.ceil(covers.length / rowCount));
    for (let r = 0; r < rowCount; r += 1) {
      const start = r * chunkSize;
      const slice = covers.slice(start, start + chunkSize);
      if (slice.length > 0) {
        buckets[r] = slice;
      } else {
        const offset = Math.floor((r * covers.length) / rowCount);
        buckets[r] = covers.slice(offset).concat(covers.slice(0, offset));
      }
    }
  } else if (covers.length < rowCount) {
    for (let r = 0; r < rowCount; r += 1) {
      const offset = r % covers.length;
      buckets[r] = covers.slice(offset).concat(covers.slice(0, offset));
    }
  } else {
    covers.forEach((item, idx) => {
      buckets[idx % rowCount].push(item);
    });
  }

  const targetMin = Math.min(maxCardsPerRow, Math.max(10, minCardsPerRow));

  return buckets.map((bucket) => {
    const source = bucket.length > 0 ? bucket : covers;
    let normalized = source;

    if (normalized.length > maxCardsPerRow) {
      const stride = normalized.length / maxCardsPerRow;
      const sampled: AlbumWallItem[] = [];
      for (let i = 0; i < maxCardsPerRow; i += 1) {
        sampled.push(normalized[Math.floor(i * stride)]);
      }
      normalized = sampled;
    }

    if (normalized.length < targetMin) {
      const padded: AlbumWallItem[] = [];
      for (let i = 0; i < targetMin; i += 1) {
        padded.push(normalized[i % normalized.length]);
      }
      normalized = padded;
    }

    return normalized;
  });
}

/**
 * 恒定像素速度行总周期（秒）：
 * 行总周期 = max(24, round(rowItems.length * secPerCard * (1 + (rowIdx % 3) * 0.09)))
 * 末尾 (1 + (rowIdx % 3) * 0.09) 为不同行制造 0% / +9% / +18% 微差视差节奏。
 */
export function computeRowDurationSec(
  itemCount: number,
  secPerCard: number,
  rowIdx: number
): number {
  const safeCount = Math.max(1, itemCount);
  const safeSec = Math.max(0.5, secPerCard);
  const parallaxMultiplier = 1 + (rowIdx % 3) * 0.09;
  return Math.max(24, Math.round(safeCount * safeSec * parallaxMultiplier));
}
