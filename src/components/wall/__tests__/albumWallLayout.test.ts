import type { AlbumWallItem } from '@/data/albumWallCovers';
import {
  WALL_SPEED_MODES,
  WALL_TILT_SPEC,
  buildWallRows,
  computeRowDurationSec,
  computeWallMetrics,
} from '@/components/wall/albumWallLayout';

function makeItems(count: number): AlbumWallItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `item-${idx}`,
    title: `Album ${idx}`,
    artist: `Artist ${idx}`,
    searchQuery: `Album ${idx}`,
    accentColor: '#669DF6',
    source: { uri: `https://example.com/${idx}.jpg` },
  }));
}

describe('albumWallLayout', () => {
  it('computes phone portrait full-bleed metrics within design spec', () => {
    const m = computeWallMetrics(390, 844);
    expect(m.isPhonePortrait).toBe(true);
    expect(m.bleedRatio).toBeGreaterThanOrEqual(0.08);
    expect(m.bleedRatio).toBeLessThanOrEqual(0.1);
    expect(m.rowCount).toBeGreaterThanOrEqual(6);
    expect(m.rowCount).toBeLessThanOrEqual(7);
    expect(m.rowGap).toBeGreaterThanOrEqual(8);
    expect(m.rowGap).toBeLessThanOrEqual(10);
    expect(m.itemGap).toBeGreaterThanOrEqual(10);
    expect(m.itemGap).toBeLessThanOrEqual(12);
    expect(m.tileRadius).toBeGreaterThanOrEqual(10);
    expect(m.tileRadius).toBeLessThanOrEqual(12);
    expect(m.tiltedScale).toBe(1.18);
    expect(m.maxCardsPerRow).toBeGreaterThanOrEqual(24);
    expect(m.maxCardsPerRow).toBeLessThanOrEqual(30);
    expect(WALL_TILT_SPEC.perspective).toBe(1000);
    expect(WALL_TILT_SPEC.tiltedRotateZDeg).toBe(-6);
    expect(WALL_TILT_SPEC.tiltedRotateXDeg).toBe(9);
    expect(WALL_TILT_SPEC.transitionDurationMs).toBe(550);
  });

  it('caps large playlists to maxCardsPerRow and pads small playlists to at least 10', () => {
    const hugeRows = buildWallRows(makeItems(2000), 7, 26, 10, false);
    expect(hugeRows).toHaveLength(7);
    for (const row of hugeRows) {
      expect(row).toHaveLength(26);
    }

    const tinyRows = buildWallRows(makeItems(4), 6, 26, 10, false);
    expect(tinyRows).toHaveLength(6);
    for (const row of tinyRows) {
      expect(row.length).toBeGreaterThanOrEqual(10);
    }
  });

  it('slices sequentially in spectrum mode so rows preserve hue order', () => {
    const items = makeItems(18);
    const rows = buildWallRows(items, 6, 26, 10, true);
    expect(rows[0][0].id).toBe('item-0');
    expect(rows[1][0].id).toBe('item-3');
    expect(rows[5][0].id).toBe('item-15');
  });

  it('computes constant-speed row duration with 0% / +9% / +18% parallax and 24s floor', () => {
    expect(WALL_SPEED_MODES.map((m) => m.secPerCard)).toEqual([4.5, 2.8, 1.7]);
    expect(computeRowDurationSec(10, 2.8, 0)).toBe(28);
    expect(computeRowDurationSec(10, 2.8, 1)).toBe(Math.round(10 * 2.8 * 1.09));
    expect(computeRowDurationSec(10, 2.8, 2)).toBe(Math.round(10 * 2.8 * 1.18));
    expect(computeRowDurationSec(10, 2.8, 3)).toBe(28);
    // 短行不低于 24s 保底
    expect(computeRowDurationSec(10, 1.7, 0)).toBe(24);
  });

  it('scales tileSize monotonically across xs / sm / md / lg cover size presets', () => {
    const xs = computeWallMetrics(390, 844, 'xs');
    const sm = computeWallMetrics(390, 844, 'sm');
    const md = computeWallMetrics(390, 844, 'md');
    const lg = computeWallMetrics(390, 844, 'lg');

    expect(xs.tileSize).toBeLessThan(sm.tileSize);
    expect(sm.tileSize).toBeLessThan(md.tileSize);
    expect(md.tileSize).toBeLessThan(lg.tileSize);
    expect(xs.rowCount).toBeGreaterThan(md.rowCount);
    expect(lg.rowCount).toBeLessThan(md.rowCount);

    // 平板竖屏微缩档保证单周期覆盖溢出宽度，无缝不露边
    const padXs = computeWallMetrics(800, 1200, 'xs');
    expect(padXs.minCardsPerRow * (padXs.tileSize + padXs.itemGap)).toBeGreaterThanOrEqual(
      padXs.expandedWidth
    );
  });
});
