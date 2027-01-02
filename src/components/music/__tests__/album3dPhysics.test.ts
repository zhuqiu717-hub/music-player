import {
  ALBUM_SPRING_SPEC,
  CYLINDER_SPEC,
  HERO_STAGE_SPEC,
  RACK_SPEC,
  computeCylinderCardTransform,
  computeCylinderLayout,
  computeHeroCardTransform,
  computeHeroDeckLayout,
  computeRackLayout,
  computeRackSleeveTransform,
  computeReleaseTarget,
  isSpringVisuallySettled,
  resolveHeroVisibleVirtualIndices,
  resolveRackSlotIndex,
  resolveVirtualIndexForPool,
  stepSpringFrame,
  wrapAlbumIndex,
} from '@/components/music/album3dPhysics';

describe('album3dPhysics - Shared Spring Engine', () => {
  it('converges critically damped spring cleanly without overshoot oscillation', () => {
    expect(ALBUM_SPRING_SPEC.drag).toEqual({ stiffness: 255, damping: 27.5 });
    expect(ALBUM_SPRING_SPEC.release).toEqual({ stiffness: 155, damping: 22.5 });
    expect(ALBUM_SPRING_SPEC.rack).toEqual({ stiffness: 170, damping: 24 });

    let pos = 0;
    let vel = 0;
    let settled = false;
    let peak = 0;
    for (let i = 0; i < 120; i += 1) {
      const next = stepSpringFrame(
        pos,
        1,
        vel,
        1 / 60,
        ALBUM_SPRING_SPEC.release.stiffness,
        ALBUM_SPRING_SPEC.release.damping,
        false
      );
      pos = next.pos;
      vel = next.vel;
      peak = Math.max(peak, pos);
      if (next.settled) {
        settled = true;
        break;
      }
    }
    expect(settled).toBe(true);
    expect(pos).toBe(1);
    expect(vel).toBe(0);
    // 临界阻尼 ζ ≈ 0.90：几乎无过冲（< 1.02）
    expect(peak).toBeLessThan(1.02);
  });

  it('clamps release inertia and respects finite boundaries and free-stop mode', () => {
    // 无限循环舞台：高速甩动被严格限幅至 ±2.5 张
    const fastFling = computeReleaseTarget(10, -5000, 145, {
      finite: false,
      maxIdx: 0,
      snapToInteger: true,
      inertiaFactor: 0.14,
      maxInertia: 2.5,
    });
    expect(fastFling).toBe(Math.round(10 + 2.5));

    // 圆柱舞台：有限边界 [0, 29]，端点橡皮筋越界后松手归零
    const reboundStart = computeReleaseTarget(-0.35, 300, 160, {
      finite: true,
      maxIdx: 29,
      snapToInteger: true,
      inertiaFactor: 0.14,
      maxInertia: 2.4,
    });
    expect(reboundStart).toBe(0);

    // 横放唱片堆：snapToInteger=false 允许自由停稳在浮点位
    const freeRack = computeReleaseTarget(2.3, -100, 50, {
      finite: true,
      maxIdx: 20,
      snapToInteger: false,
      inertiaFactor: 0.14,
      maxInertia: 3.6,
    });
    expect(freeRack).toBeCloseTo(2.3 + 2 * 0.14, 4);
  });

  it('keeps visual settle false while dragging or crossing intermediate albums, and true only at rest', () => {
    // 拖拽中即便 pos 刚好停在整数位上也绝不触发落定取色
    expect(isSpringVisuallySettled(1.0, 1.0, 0, true)).toBe(false);
    // 松手后正在飞掠中间专辑（距离目标较远或速度仍大）不触发落定取色
    expect(isSpringVisuallySettled(1.0, 2.0, 4.5, false)).toBe(false);
    expect(isSpringVisuallySettled(1.98, 2.0, 0.5, false)).toBe(false);
    // 真正停稳在最终专辑时触发一次落定
    expect(isSpringVisuallySettled(1.98, 2.0, 0.03, false)).toBe(true);
    expect(isSpringVisuallySettled(2.0, 2.0, 0, false)).toBe(true);
  });
});

describe('album3dPhysics - Hero 3D Deck (Surface 1)', () => {
  it('computes compact hero deck dimensions matching original tablet and phone proportions', () => {
    const phoneLayout = computeHeroDeckLayout(390, true, false, 844);
    expect(phoneLayout.cardSize).toBeGreaterThanOrEqual(116);
    expect(phoneLayout.cardSize).toBeLessThanOrEqual(148);
    expect(phoneLayout.stepX / phoneLayout.cardSize).toBeGreaterThanOrEqual(0.58);
    expect(phoneLayout.stepX / phoneLayout.cardSize).toBeLessThanOrEqual(0.66);
    expect(phoneLayout.dragUnit).toBe(145);

    // 竖屏平板严格还原图二原版 140~180dp 精致尺寸与紧凑舞台高度
    const tabletPortrait = computeHeroDeckLayout(700, false, false, 1080);
    expect(tabletPortrait.cardSize).toBeGreaterThanOrEqual(140);
    expect(tabletPortrait.cardSize).toBeLessThanOrEqual(180);
    expect(tabletPortrait.stageHeight).toBeLessThanOrEqual(220);

    expect(HERO_STAGE_SPEC.perspective).toBe(1200);
    expect(HERO_STAGE_SPEC.cardRadius).toBe(12);
    expect(HERO_STAGE_SPEC.dragSpring).toMatchObject({ stiffness: 255, damping: 27.5 });
    expect(HERO_STAGE_SPEC.snapSpring).toMatchObject({ stiffness: 155, damping: 22.5 });
  });

  it('matches exact PC 3D arc transform, opacity fade, depth dimming and zIndex formulas', () => {
    const stepX = 120;
    const center = computeHeroCardTransform(0, stepX);
    expect(center.translateX).toBe(0);
    expect(center.translateY).toBe(0);
    expect(center.rotateYDeg).toBeCloseTo(0, 6);
    expect(center.rotateZDeg).toBeCloseTo(0, 6);
    expect(center.scale).toBeCloseTo(1.04, 4);
    expect(center.zIndex).toBe(32);
    expect(center.dimOpacity).toBe(0);
    expect(center.glareOpacity).toBe(1);
    expect(center.opacity).toBe(1);
    expect(center.blurOpacity).toBe(0);

    const rightOne = computeHeroCardTransform(1, stepX);
    expect(rightOne.translateX).toBeCloseTo(1 * stepX - 1 * 3.8, 4);
    expect(rightOne.translateY).toBeCloseTo(5.2 + 3.5, 4);
    expect(rightOne.rotateYDeg).toBeCloseTo(-11.5, 4);
    expect(rightOne.rotateZDeg).toBeCloseTo(2.5, 4);
    expect(rightOne.scale).toBeCloseTo(1.04 - 0.145, 4);
    expect(rightOne.zIndex).toBe(26);
    expect(rightOne.dimOpacity).toBeCloseTo(0.11, 4);
    expect(rightOne.opacity).toBeCloseTo(1 - (1 - 0.35) * 0.25, 4);

    const farLeft = computeHeroCardTransform(-4, stepX);
    expect(farLeft.translateX).toBeCloseTo(-(4 * stepX - 3.6 * 3.6 * 3.8), 4);
    expect(farLeft.scale).toBe(0.54);
    expect(farLeft.dimOpacity).toBe(0.42);
    expect(farLeft.zIndex).toBe(8);
    expect(farLeft.opacity).toBe(0);
  });

  it('converges virtual window for <7 items and preserves 8 of 9 absolute vIdx keys on step', () => {
    expect(resolveHeroVisibleVirtualIndices(0, 1)).toEqual([0]);
    expect(resolveHeroVisibleVirtualIndices(0, 2)).toEqual([0, 1]);
    expect(resolveHeroVisibleVirtualIndices(0, 3)).toEqual([-1, 0, 1]);
    expect(resolveHeroVisibleVirtualIndices(0, 5)).toEqual([-2, -1, 0, 1, 2]);

    const win0 = resolveHeroVisibleVirtualIndices(10, 100);
    const win1 = resolveHeroVisibleVirtualIndices(11, 100);
    expect(win0).toHaveLength(9);
    const set0 = new Set(win0);
    const kept = win1.filter((v) => set0.has(v)).length;
    expect(kept).toBe(8);

    // 保留旧池化工具兼容性
    expect(resolveVirtualIndexForPool(0, 0, 9)).toBe(0);
    expect(wrapAlbumIndex(-1, 50)).toBe(49);
    expect(wrapAlbumIndex(50, 50)).toBe(0);
  });
});

describe('album3dPhysics - Horizontal 3D Album Rack (Surface 2)', () => {
  it('computes phone rack layout with 6-8 visible sleeves, 120-132dp cards and 46-54dp stepX', () => {
    const layout = computeRackLayout(390, true);
    expect(layout.cardSize).toBeGreaterThanOrEqual(120);
    expect(layout.cardSize).toBeLessThanOrEqual(132);
    expect(layout.visibleCount).toBeGreaterThanOrEqual(6);
    expect(layout.visibleCount).toBeLessThanOrEqual(8);
    expect(layout.stepX).toBeGreaterThanOrEqual(46);
    expect(layout.stepX).toBeLessThanOrEqual(54);
    expect(layout.topClearance).toBeGreaterThanOrEqual(36);
    expect(layout.topClearance).toBeLessThanOrEqual(44);
    expect(RACK_SPEC.perspective).toBe(1000);
    expect(RACK_SPEC.defaultRotateYDeg).toBe(-26);
    expect(RACK_SPEC.defaultRotateXDeg).toBe(5);
    expect(RACK_SPEC.flyTranslateY).toBe(-30);
    expect(RACK_SPEC.flyCounterRotateYDeg).toBe(26);
    expect(RACK_SPEC.flyCounterRotateXDeg).toBe(-5);
    expect(RACK_SPEC.flyScale).toBe(1.18);
    expect(RACK_SPEC.flyZIndex).toBe(80);
  });

  it('applies push-out, enter-fade, neighbor push-away and depth dim accurately', () => {
    const stepX = 48;
    const vis = 7;

    const normalFront = computeRackSleeveTransform(0, 0, -1, vis, stepX);
    expect(normalFront.tx).toBe(0);
    expect(normalFront.rotYDeg).toBe(-26);
    expect(normalFront.dimOpacity).toBe(0);

    const normalBack = computeRackSleeveTransform(6, 6, -1, vis, stepX);
    expect(normalBack.dimOpacity).toBeCloseTo(0.08, 4);

    // 前排推走 (rel < 0)
    const pushedOut = computeRackSleeveTransform(-0.5, 0, -1, vis, stepX);
    expect(pushedOut.tx).toBeCloseTo(-0.5 * stepX - 0.5 * 26, 4);
    expect(pushedOut.ty).toBeCloseTo(3, 4);
    expect(pushedOut.rotYDeg).toBeCloseTo(-26 - 8, 4);
    expect(pushedOut.scale).toBeCloseTo(1 - 0.04, 4);
    expect(pushedOut.opacity).toBeCloseTo(1 - 0.46, 4);

    // 后排补位 (rel > vis - 1)：enter * 14
    const entering = computeRackSleeveTransform(6.5, 7, -1, vis, stepX);
    expect(entering.tx).toBeCloseTo(6.5 * stepX + 0.5 * 14, 4);
    expect(entering.scale).toBeCloseTo(1 - 0.035, 4);
    expect(entering.opacity).toBeCloseTo(1 - 0.425, 4);

    // 邻卡让位：左侧 -16dp，右侧 +38dp，其他卡压暗 0.22，自身 zIndex 80 且去压暗
    const leftNeighbor = computeRackSleeveTransform(1, 1, 2, vis, stepX);
    const selfFlying = computeRackSleeveTransform(2, 2, 2, vis, stepX);
    const rightNeighbor = computeRackSleeveTransform(3, 3, 2, vis, stepX);
    expect(leftNeighbor.tx).toBe(1 * stepX - 16);
    expect(leftNeighbor.dimOpacity).toBe(0.22);
    expect(rightNeighbor.tx).toBe(3 * stepX + 38);
    expect(rightNeighbor.dimOpacity).toBe(0.22);
    expect(selfFlying.zIndex).toBe(80);
    expect(selfFlying.dimOpacity).toBe(0);

    // 左前压右后遮挡秩序 + 退场封套柔退后排
    const frontCard = computeRackSleeveTransform(0, 1, -1, vis, stepX);
    const secondCard = computeRackSleeveTransform(1, 2, -1, vis, stepX);
    const exitingCard = computeRackSleeveTransform(-0.6, 0, -1, vis, stepX);
    expect(frontCard.zIndex).toBeGreaterThan(secondCard.zIndex);
    expect(frontCard.zIndex).toBeGreaterThan(exitingCard.zIndex);
    expect(resolveRackSlotIndex(0, 0, 12)).toBe(0);
  });
});

describe('album3dPhysics - Playlist 3D Cylinder Stage (Surface 3)', () => {
  it('computes inside concave panoramic cylinder with perspective counter-compensation', () => {
    const phoneLayout = computeCylinderLayout(390, 844, 'inside');
    expect(phoneLayout.perspectiveDist).toBeGreaterThanOrEqual(860);
    expect(phoneLayout.perspectiveDist).toBeLessThanOrEqual(980);
    expect(phoneLayout.halfSpan).toBe(3); // 7 张窗口（铺满手机屏 + 1 张外延缓冲）
    expect(phoneLayout.stepDeg).toBe(14.8);
    expect(phoneLayout.dragUnit).toBe(CYLINDER_SPEC.dragUnit);

    const tabletLayout = computeCylinderLayout(1024, 768, 'inside');
    expect(tabletLayout.perspectiveDist).toBe(1120);
    expect(tabletLayout.halfSpan).toBe(4); // 9 张窗口（铺满平板屏 + 1 张外延缓冲）

    const center = computeCylinderCardTransform(0, 'inside', tabletLayout);
    const right1 = computeCylinderCardTransform(1, 'inside', tabletLayout);
    const right3 = computeCylinderCardTransform(3, 'inside', tabletLayout);

    // 正中主卡 zIndex 80 且表观缩放 1.12 永远大于两侧环抱卡（透视反补偿生效）
    expect(center.zIndex).toBe(80);
    expect(center.projectedScale).toBeCloseTo(1.12, 4);
    expect(center.rotateYDeg).toBeCloseTo(0, 6);
    expect(center.dimOpacity).toBe(0);

    // 右侧卡朝向观众内侧（rotateY 为负），且表观尺寸递减不会盖过主卡
    expect(right1.rotateYDeg).toBeCloseTo(-14.8, 4);
    expect(right1.projectedScale).toBeLessThan(center.projectedScale);
    expect(right3.projectedScale).toBeLessThan(right1.projectedScale);
    expect(right3.zIndex).toBeGreaterThan(right1.zIndex);
    expect(right3.dimOpacity).toBeCloseTo(0.27, 4);
    // 验证反补偿原始 scale = desiredScale / perspFactor
    expect(right3.scale * right3.perspFactor).toBeCloseTo(right3.projectedScale, 5);
  });

  it('computes outside convex cylinder with positive rotateY, depth recession and edge fade', () => {
    const phoneLayout = computeCylinderLayout(390, 844, 'outside');
    expect(phoneLayout.perspectiveDist).toBeGreaterThanOrEqual(980);
    expect(phoneLayout.perspectiveDist).toBeLessThanOrEqual(1100);
    expect(phoneLayout.stepDeg).toBe(15.2);

    const tabletLayout = computeCylinderLayout(1024, 768, 'outside');
    expect(tabletLayout.perspectiveDist).toBe(1340);

    const center = computeCylinderCardTransform(0, 'outside', tabletLayout);
    const right2 = computeCylinderCardTransform(2, 'outside', tabletLayout);
    const edge = computeCylinderCardTransform(5.8, 'outside', tabletLayout);

    expect(center.zIndex).toBe(70);
    expect(center.scale).toBeCloseTo(1.06, 4);
    expect(center.translateZ).toBeCloseTo(0, 6);

    // 圆柱外：正号 rotateY，translateZ 向远处退去（< 0），zIndex 随距离递减
    expect(right2.rotateYDeg).toBeCloseTo(30.4, 4);
    expect(right2.translateZ).toBeLessThan(0);
    expect(right2.zIndex).toBe(54);
    expect(right2.dimOpacity).toBeCloseTo(0.2, 4);
    expect(right2.projectedScale).toBeLessThan(center.projectedScale);

    // 边缘 > 5.0 时柔和淡出
    expect(edge.opacity).toBeLessThan(0.05);
    expect(edge.dimOpacity).toBe(0.58);
  });
});
