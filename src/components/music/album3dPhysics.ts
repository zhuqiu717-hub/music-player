export const ALBUM_SPRING_SPEC = {
  /** 手指拖拽中：极低延迟跟手，同时把触控采样抖动熨平 */
  drag: { stiffness: 255, damping: 27.5 },
  /** 松手归位中：阻尼比 ζ ≈ 0.90，实体落位干脆利落，绝不来回晃荡 */
  release: { stiffness: 155, damping: 22.5 },
  /** 横放唱片堆自由停稳弹簧 */
  rack: { stiffness: 170, damping: 24 },
  rubberBand: 0.35,
  inertiaFactor: 0.14,
  defaultMaxInertia: 2.5,
  cylinderMaxInertia: 2.4,
  rackMaxInertia: 3.6,
  moveThresholdDp: 6,
  settlePosEps: 0.0012,
  settleVelEps: 0.002,
  /** 视觉落定阈值：手指松开且弹簧逼近静止时触发一次最终选中（如背景取色），滑动途中绝不误触发 */
  visualSettlePosEps: 0.035,
  visualSettleVelEps: 0.08,
} as const;

export const HERO_STAGE_SPEC = {
  slotCount: 9,
  perspective: 1200,
  cardRadius: 12,
  dragUnit: 145,
  dragSpring: { stiffness: 255, damping: 27.5, mass: 1 },
  snapSpring: { stiffness: 155, damping: 22.5, mass: 1 },
} as const;

export const RACK_SPEC = {
  /** 外层与内层统一透视焦距 1000dp，精准还原黑胶唱片架斜插立体感 */
  perspective: 1000,
  cardRadius: 10,
  defaultRotateYDeg: -26,
  defaultRotateXDeg: 5,
  flyTranslateY: -30,
  flyCounterRotateYDeg: 26,
  flyCounterRotateXDeg: -5,
  flyScale: 1.18,
  flyZIndex: 80,
  neighborPushLeft: -16,
  neighborPushRight: 38,
  topClearance: 40,
  dragSpring: { stiffness: 255, damping: 27.5, mass: 1 },
  scrollSpring: { stiffness: 170, damping: 24, mass: 1 },
  flySpring: { stiffness: 240, damping: 17, mass: 0.9 },
} as const;

export const CYLINDER_SPEC = {
  dragUnit: 160,
  rubberBand: 0.35,
  maxInertia: 2.4,
  cardRadius: 14,
  phoneHalfSpan: 3, // 7 张虚拟窗口（-3..+3，铺满手机全屏并留 1 张外延缓冲，免渲染屏外冗余卡）
  tabletHalfSpan: 4, // 9 张虚拟窗口（-4..+4，铺满平板全屏并留 1 张外延缓冲）
  inside: {
    perspectiveDist: 1120,
    phonePerspectiveMin: 860,
    phonePerspectiveMax: 980,
    baseRadius: 820,
    stepDeg: 14.8,
    baseZOffset: 195,
  },
  outside: {
    perspectiveDist: 1340,
    phonePerspectiveMin: 980,
    phonePerspectiveMax: 1100,
    baseRadius: 780,
    stepDeg: 15.2,
  },
} as const;

export type CylinderPerspectiveMode = 'outside' | 'inside';

export interface SpringStepResult {
  pos: number;
  vel: number;
  settled: boolean;
}

export interface ReleaseTargetOptions {
  finite: boolean;
  maxIdx: number;
  snapToInteger: boolean;
  inertiaFactor: number;
  maxInertia: number;
}

export interface HeroDeckLayout {
  cardSize: number;
  stepX: number;
  dragUnit: number;
  stageHeight: number;
  topPadding: number;
}

export interface HeroCardTransform {
  translateX: number;
  translateY: number;
  rotateYDeg: number;
  rotateZDeg: number;
  scale: number;
  zIndex: number;
  dimOpacity: number;
  glareOpacity: number;
  opacity: number;
  /** 景深渐进模糊层不透明度（中心 0 最清晰，离焦越远越柔和模糊） */
  blurOpacity: number;
}

export interface RackLayout {
  cardSize: number;
  stepX: number;
  visibleCount: number;
  stageHeight: number;
  topClearance: number;
  stageWidth: number;
}

export interface RackSleeveTransform {
  tx: number;
  ty: number;
  rotYDeg: number;
  rotXDeg: number;
  scale: number;
  opacity: number;
  dimOpacity: number;
  /** 景深渐进模糊层不透明度（前排清晰，远端与退场封套柔和渐糊） */
  blurOpacity: number;
  zIndex: number;
}

export interface CylinderLayout {
  cardSize: number;
  reflectionHeight: number;
  stageHeight: number;
  screenScale: number;
  perspectiveDist: number;
  radius: number;
  stepDeg: number;
  zOffset: number;
  dragUnit: number;
  halfSpan: number;
}

export interface CylinderCardTransform {
  /** 原始圆柱 3D 坐标 */
  translateX: number;
  translateY: number;
  translateZ: number;
  /** 透视缩放系数 perspectiveDist / max(460, perspectiveDist - translateZ) */
  perspFactor: number;
  /** 含透视反补偿的原始 scale（与 CSS translate3d 语义完全一致） */
  scale: number;
  /** 投影到 RN 平面后的最终坐标与缩放（精确等价于 CSS translate3d + perspective） */
  projectedX: number;
  projectedY: number;
  projectedScale: number;
  rotateYDeg: number;
  zIndex: number;
  dimOpacity: number;
  opacity: number;
  blurOpacity: number;
  centerChromeOpacity: number;
}

/**
 * UI 线程二阶临界阻尼弹簧单帧积分（与 PC 端 rAF 物理引擎公式逐项对齐）
 */
export function stepSpringFrame(
  pos: number,
  targetPos: number,
  vel: number,
  dtSec: number,
  stiffness: number,
  damping: number,
  isDragging: boolean
): SpringStepResult {
  'worklet';
  const dt = Math.min(0.04, Math.max(0.001, dtSec));
  const diff = targetPos - pos;
  const accel = diff * stiffness - vel * damping;
  const nextVel = vel + accel * dt;
  const nextPos = pos + nextVel * dt;

  if (
    !isDragging &&
    Math.abs(targetPos - nextPos) < ALBUM_SPRING_SPEC.settlePosEps &&
    Math.abs(nextVel) < ALBUM_SPRING_SPEC.settleVelEps
  ) {
    return {
      pos: targetPos,
      vel: 0,
      settled: true,
    };
  }

  return {
    pos: nextPos,
    vel: nextVel,
    settled: false,
  };
}

/**
 * 判断弹簧是否已进入最终落定状态（手指已松开且位置/速度均逼近静止）：
 * 用于延迟触发高开销副作用（如提取专辑封面主色、切换全屏流体背景），
 * 确保滑动途中经过中间专辑时保持原背景色不变。
 */
export function isSpringVisuallySettled(
  pos: number,
  targetPos: number,
  vel: number,
  isDragging: boolean
): boolean {
  'worklet';
  if (isDragging) return false;
  return (
    Math.abs(targetPos - pos) < ALBUM_SPRING_SPEC.visualSettlePosEps &&
    Math.abs(vel) < ALBUM_SPRING_SPEC.visualSettleVelEps
  );
}

/**
 * 统一克制惯性投掷落点计算（UI 线程 worklet）：
 * velocityCards = -velocityX / dragUnit
 * inertia = clamp(velocityCards * inertiaFactor, -maxInertia, maxInertia)
 */
export function computeReleaseTarget(
  currentTarget: number,
  velocityX: number,
  dragUnit: number,
  options: ReleaseTargetOptions
): number {
  'worklet';
  const safeUnit = Math.max(36, dragUnit);
  const velocityCards = -velocityX / safeUnit;
  const rawInertia = velocityCards * options.inertiaFactor;
  const inertia = Math.max(
    -options.maxInertia,
    Math.min(options.maxInertia, rawInertia)
  );
  const projected = currentTarget + inertia;
  const next = options.snapToInteger ? Math.round(projected) : projected;
  if (options.finite) {
    return Math.max(0, Math.min(Math.max(0, options.maxIdx), next));
  }
  return next;
}

export function wrapAlbumIndex(vIdx: number, total: number): number {
  'worklet';
  if (total <= 0) return 0;
  return ((vIdx % total) + total) % total;
}

/**
 * 解析首页顶部无限循环舞台的绝对虚拟索引窗口（vIdx）：
 * - >= 7 首：9 槽位虚拟窗口 [windowCenter - 4 .. windowCenter + 4]
 * - < 7 首：按实际张数收敛，不重复堆叠同一张封面
 * - 渲染 key 必须绑定绝对 vIdx，切歌时重叠卡片零卸载闪屏
 */
export function resolveHeroVisibleVirtualIndices(
  windowCenter: number,
  totalItems: number
): number[] {
  if (totalItems <= 0) return [];
  if (totalItems === 1) return [windowCenter];
  if (totalItems === 2) return [windowCenter, windowCenter + 1];

  let minOffset: number;
  let maxOffset: number;
  if (totalItems >= 7) {
    minOffset = -4;
    maxOffset = 4;
  } else if (totalItems === 6) {
    minOffset = -2;
    maxOffset = 3;
  } else if (totalItems === 5) {
    minOffset = -2;
    maxOffset = 2;
  } else if (totalItems === 4) {
    minOffset = -1;
    maxOffset = 2;
  } else {
    // 3 首
    minOffset = -1;
    maxOffset = 1;
  }

  const out: number[] = [];
  for (let o = minOffset; o <= maxOffset; o += 1) {
    out.push(windowCenter + o);
  }
  return out;
}

/**
 * 保留槽位池解析辅助（兼容既有单测与引用）
 */
export function resolveVirtualIndexForPool(
  poolIdx: number,
  centerInt: number,
  slotCount: number = HERO_STAGE_SPEC.slotCount
): number {
  'worklet';
  const half = Math.floor(slotCount / 2);
  const minV = centerInt - half;
  const offset = (((poolIdx - minV) % slotCount) + slotCount) % slotCount;
  return minV + offset;
}

export function resolveRackSlotIndex(
  slotIdx: number,
  windowStart: number,
  poolSize: number
): number {
  'worklet';
  const minIdx = windowStart - 2;
  const offset = (((slotIdx - minIdx) % poolSize) + poolSize) % poolSize;
  return minIdx + offset;
}

/**
 * 计算首页顶部实体 3D 层叠弧形舞台布局（严格对齐原版紧凑尺寸比例）：
 * - 平板竖屏（!isPhone && !isWide）：140~180dp（对齐图二原版，首屏清爽呈现 5 张主卡 + 两侧微露且不挤压下方分区）；
 * - 平板宽屏（isWide）：128~164dp；
 * - 手机竖屏（isPhone）：116~148dp，步距约卡片宽度的 62%~68%，保留充足叠层立体感。
 */
export function computeHeroDeckLayout(
  stageWidth: number,
  isPhone: boolean,
  isWide: boolean,
  viewportHeight: number
): HeroDeckLayout {
  const safeW = Math.max(300, Math.round(stageWidth));
  const isCompactLandscape = !isWide && safeW > viewportHeight && viewportHeight < 540;

  let cardSize: number;
  if (isWide) {
    cardSize = Math.round(Math.min(164, Math.max(128, safeW * 0.285)));
  } else if (isCompactLandscape) {
    const heightBudget = Math.max(118, Math.round(viewportHeight * 0.42));
    cardSize = Math.round(
      Math.min(168, heightBudget, Math.max(126, safeW * 0.255))
    );
  } else if (!isPhone) {
    // 竖屏平板严格还原图二原版 140~180dp 精致尺寸
    cardSize = Math.round(Math.min(180, Math.max(140, safeW * 0.255)));
  } else {
    cardSize = Math.round(Math.min(148, Math.max(116, safeW * 0.35)));
  }

  const stepX = Math.round(cardSize * (isPhone ? 0.62 : 0.68));
  const dragUnit = HERO_STAGE_SPEC.dragUnit;
  const topPadding = 8;
  // 紧凑预留中心 1.04 倍放大与两侧微坠弧线空间，不挤压下方正在播放与最近播放区
  const stageHeight = Math.round(cardSize * 1.04 + 28);

  return {
    cardSize,
    stepX,
    dragUnit,
    stageHeight,
    topPadding,
  };
}

/**
 * 专辑面 1：首页顶部「实体 3D 层叠弧形舞台」单卡变换（UI 线程 worklet，严格对齐 PC 公式）：
 * - translateX = sign * (abs * stepX - min(abs, 3.6)^2 * 3.8)
 * - translateY = abs^2 * 5.2 + abs * 3.5
 * - perspective: 1200, rotateY = -offset * 11.5deg, rotateZ = offset * 2.5deg
 * - scale = max(0.54, 1.04 - abs * 0.145)
 * - zIndex = max(1, 32 - round(abs * 6))
 * - opacity = (1 - max(0, abs - 0.35) * 0.25) * (abs > 3.15 ? max(0, 1 - (abs - 3.15) / 0.75) : 1)
 * - dimOpacity = min(0.42, abs * 0.11)
 */
export function computeHeroCardTransform(
  offset: number,
  stepX: number
): HeroCardTransform {
  'worklet';
  const abs = Math.abs(offset);
  const sign = offset < 0 ? -1 : offset > 0 ? 1 : 0;
  const clampedAbs = Math.min(abs, 3.6);

  const translateX = sign * (abs * stepX - clampedAbs * clampedAbs * 3.8);
  const translateY = abs * abs * 5.2 + abs * 3.5;
  const rotateYDeg = -offset * 11.5;
  const rotateZDeg = offset * 2.5;
  const scale = Math.max(0.54, 1.04 - abs * 0.145);
  const zIndex = Math.max(1, 32 - Math.round(abs * 6));
  const dimOpacity = Math.min(0.42, abs * 0.11);
  const glareOpacity = Math.max(0, 1 - abs * 1.4);

  let opacity = 1 - Math.max(0, abs - 0.35) * 0.25;
  if (abs > 3.15) {
    opacity *= Math.max(0, 1 - (abs - 3.15) / 0.75);
  }
  opacity = Math.max(0, Math.min(1, opacity));

  // 中心保持锐利，离焦后平滑过渡到柔和景深柔焦
  const blurOpacity =
    abs <= 0.35
      ? 0
      : Math.min(0.68, (abs - 0.35) * 0.26);

  return {
    translateX,
    translateY,
    rotateYDeg,
    rotateZDeg,
    scale,
    zIndex,
    dimOpacity,
    glareOpacity,
    opacity,
    blurOpacity,
  };
}

/**
 * 专辑面 2：横放 3D 黑胶唱片架布局（适配手机竖屏与平板）：
 * - 手机竖屏：卡片 120~132dp，同屏 6~8 张，步距 46~54dp；
 * - 平板端：卡片 134~148dp，同屏最多 9 张，步距 52~68dp；
 * - 顶部预留 40dp（36~44dp）飞出净空，防飞出削顶。
 */
export function computeRackLayout(
  containerWidth: number,
  isPhone: boolean
): RackLayout {
  const safeW = Math.max(300, Math.round(containerWidth));
  const cardSize = isPhone
    ? Math.round(Math.min(132, Math.max(120, safeW * 0.33)))
    : Math.round(Math.min(148, Math.max(134, safeW * 0.21)));
  const usableW = Math.max(220, safeW - 24);

  const rawStep = isPhone ? 48 : 62;
  const maxVisible = isPhone ? 8 : 9;
  const fitCount = Math.floor((usableW - cardSize) / rawStep) + 1;
  const visibleCount = Math.max(6, Math.min(maxVisible, fitCount));
  const idealStep =
    visibleCount > 1
      ? Math.round((usableW - cardSize) / (visibleCount - 1))
      : rawStep;
  const stepX = isPhone
    ? Math.max(46, Math.min(54, idealStep))
    : Math.max(52, Math.min(68, idealStep));

  const topClearance = RACK_SPEC.topClearance;
  const stageHeight = topClearance + cardSize + 24;
  const stageWidth = (visibleCount - 1) * stepX + cardSize;

  return {
    cardSize,
    stepX,
    visibleCount,
    stageHeight,
    topClearance,
    stageWidth,
  };
}

/**
 * 专辑面 2：横放 3D 唱片架单张封套空间物理曲线（UI 线程 worklet）：
 * - 邻卡物理让位：idx < flyingIdx 左移 -16dp，idx > flyingIdx 右推 +38dp
 * - 默认斜立：perspective 1000, rotateY -26deg, rotateX 5deg
 * - 前排滑出 (rel < 0)：tx = baseX - out*26, ty = out*6, rotY = -26 - out*16, scale = max(0.84, 1 - out*0.08), opacity = max(0, 1 - out*0.92)
 * - 后排补位 (rel > visibleCount - 1)：tx = baseX + enter*14, scale = max(0.86, 1 - enter*0.07), opacity = max(0, 1 - enter*0.85)
 * - 景深压暗：有飞出卡时其他卡 dimOpacity = 0.22；否则 min(0.28, max(0, rel - 5) * 0.08)
 */
export function computeRackSleeveTransform(
  rel: number,
  idx: number,
  flyingIdx: number,
  visibleCount: number,
  stepX: number
): RackSleeveTransform {
  'worklet';
  const isFlying = flyingIdx === idx;
  let pushAway = 0;
  if (flyingIdx >= 0 && !isFlying) {
    pushAway = idx < flyingIdx ? RACK_SPEC.neighborPushLeft : RACK_SPEC.neighborPushRight;
  }

  const baseX = rel * stepX + pushAway;
  let tx = baseX;
  let ty = 0;
  let rotYDeg: number = RACK_SPEC.defaultRotateYDeg;
  const rotXDeg: number = RACK_SPEC.defaultRotateXDeg;
  let scale = 1;
  let opacity = 1;
  let dimOpacity = 0;
  let blurOpacity = 0;

  if (rel < 0) {
    const out = Math.min(2.2, -rel);
    tx = baseX - out * 26;
    ty = out * 6;
    rotYDeg = RACK_SPEC.defaultRotateYDeg - out * 16;
    scale = Math.max(0.84, 1 - out * 0.08);
    opacity = Math.max(0, 1 - out * 0.92);
    dimOpacity = Math.min(0.32, 0.12 + out * 0.12);
    blurOpacity = Math.min(0.76, 0.12 + out * 0.64);
  } else if (rel > visibleCount - 1) {
    const enter = rel - (visibleCount - 1);
    tx = baseX + enter * 14;
    scale = Math.max(0.86, 1 - enter * 0.07);
    opacity = Math.max(0, 1 - enter * 0.85);
    dimOpacity = 0.28;
    blurOpacity = Math.min(0.76, 0.28 + enter * 0.44);
  } else if (isFlying) {
    dimOpacity = 0;
    blurOpacity = 0;
  } else if (flyingIdx >= 0) {
    dimOpacity = 0.22;
    blurOpacity = 0.36;
  } else {
    dimOpacity = Math.min(0.28, Math.max(0, rel - 5) * 0.08);
    blurOpacity = Math.min(0.26, Math.max(0, rel - 4) * 0.07);
  }

  // 左前排压右后排（对齐图二）；退场封套在柔和半透（rel < -0.45）后顺滑退入前排后方
  const zIndex = isFlying
    ? RACK_SPEC.flyZIndex
    : rel < -0.45
      ? Math.max(1, 38 - Math.round(-rel * 10))
      : rel < 0
        ? 40
        : Math.max(1, 40 - Math.round(rel * 2));

  return {
    tx,
    ty,
    rotYDeg,
    rotXDeg,
    scale,
    opacity,
    dimOpacity,
    blurOpacity,
    zIndex,
  };
}

/**
 * 专辑面 3：歌单详情「3D 圆柱内 / 圆柱外环绕舞台」尺寸与透视参数计算
 */
export function computeCylinderLayout(
  viewportWidth: number,
  viewportHeight: number,
  mode: CylinderPerspectiveMode
): CylinderLayout {
  const safeW = Math.max(320, Math.round(viewportWidth));
  const safeH = Math.max(380, Math.round(viewportHeight));
  const isCompact = safeW < 600;

  // 以 960dp 为 PC/大平板基准比例，手机按屏宽等比收敛半径，确保同屏 5~7 张立体环列不溢出
  const screenScale = Math.max(0.46, Math.min(1.0, safeW / 960));

  const cardSize = Math.round(
    isCompact
      ? Math.min(safeW * 0.56, Math.max(188, safeH * 0.42), 252)
      : Math.min(safeW * 0.34, Math.max(220, safeH * 0.46), 320)
  );
  const reflectionHeight = Math.round(cardSize * 0.2);
  const stageHeight = Math.round(cardSize * 1.18 + reflectionHeight + 36);

  if (mode === 'inside') {
    const perspectiveDist = isCompact
      ? Math.round(
          Math.max(
            CYLINDER_SPEC.inside.phonePerspectiveMin,
            Math.min(
              CYLINDER_SPEC.inside.phonePerspectiveMax,
              820 + (safeW - 320) * 0.55
            )
          )
        )
      : CYLINDER_SPEC.inside.perspectiveDist;
    return {
      cardSize,
      reflectionHeight,
      stageHeight,
      screenScale,
      perspectiveDist,
      radius: CYLINDER_SPEC.inside.baseRadius * screenScale,
      stepDeg: CYLINDER_SPEC.inside.stepDeg,
      zOffset: CYLINDER_SPEC.inside.baseZOffset * screenScale,
      dragUnit: CYLINDER_SPEC.dragUnit,
      halfSpan: isCompact
        ? CYLINDER_SPEC.phoneHalfSpan
        : CYLINDER_SPEC.tabletHalfSpan,
    };
  }

  const perspectiveDist = isCompact
    ? Math.round(
        Math.max(
          CYLINDER_SPEC.outside.phonePerspectiveMin,
          Math.min(
            CYLINDER_SPEC.outside.phonePerspectiveMax,
            960 + (safeW - 320) * 0.5
          )
        )
      )
    : CYLINDER_SPEC.outside.perspectiveDist;

  return {
    cardSize,
    reflectionHeight,
    stageHeight,
    screenScale,
    perspectiveDist,
    radius: CYLINDER_SPEC.outside.baseRadius * screenScale,
    stepDeg: CYLINDER_SPEC.outside.stepDeg,
    zOffset: 0,
    dragUnit: CYLINDER_SPEC.dragUnit,
    halfSpan: isCompact
      ? CYLINDER_SPEC.phoneHalfSpan
      : CYLINDER_SPEC.tabletHalfSpan,
  };
}

/**
 * 专辑面 3：歌单详情「3D 圆柱内 / 圆柱外环绕舞台」单卡三角函数变换（UI 线程 worklet）：
 * - clamped = clamp(offset, -5.8, 5.8)
 * - 圆柱内（inside）：凹面全景环抱，rotateY = -clamped * stepDeg，带透视反补偿缩放防止两侧比主卡更大
 * - 圆柱外（outside）：凸面环绕退远，rotateY = +clamped * stepDeg，景深缩退与柔和淡出
 * - 同时输出解析透视投影后的 projectedX / projectedY / projectedScale，解决 RN 原生无 translateZ 样式键的平台差异
 */
export function computeCylinderCardTransform(
  offset: number,
  mode: CylinderPerspectiveMode,
  layout: CylinderLayout
): CylinderCardTransform {
  'worklet';
  const clamped = Math.max(-5.8, Math.min(5.8, offset));
  const abs = Math.abs(clamped);
  const rad = (clamped * layout.stepDeg * Math.PI) / 180;
  const sinRad = Math.sin(rad);
  const cosRad = Math.cos(rad);
  const perspectiveDist = layout.perspectiveDist;

  if (mode === 'inside') {
    const translateX = layout.radius * sinRad;
    const translateZ = layout.radius * (1 - cosRad) - layout.zOffset;
    const rotateYDeg = -clamped * layout.stepDeg;
    const translateY = -Math.min(abs, 5) * 1.8;

    const perspFactor =
      perspectiveDist / Math.max(460, perspectiveDist - translateZ);
    const desiredScale =
      abs < 0.65
        ? 1.12 - abs * 0.14
        : Math.max(0.72, 1.0 - abs * 0.048);
    const scale = desiredScale / perspFactor;

    let opacity = 1 - Math.max(0, abs - 0.6) * 0.11;
    if (abs > 5.0) {
      opacity *= Math.max(0, 1 - (abs - 5.0) / 0.85);
    }
    opacity = Math.max(0, Math.min(1, opacity));

    const zIndex = abs < 0.45 ? 80 : Math.round(30 + abs * 5);
    const dimOpacity = Math.min(0.55, abs * 0.09);
    const blurOpacity =
      abs <= 0.35 ? 0 : Math.min(0.72, (abs - 0.35) * 0.2);
    const centerChromeOpacity = Math.max(0, Math.min(1, 1 - abs * 1.8));

    return {
      translateX,
      translateY,
      translateZ,
      perspFactor,
      scale,
      projectedX: translateX * perspFactor,
      projectedY: translateY * perspFactor,
      projectedScale: desiredScale,
      rotateYDeg,
      zIndex,
      dimOpacity,
      opacity,
      blurOpacity,
      centerChromeOpacity,
    };
  }

  // mode === 'outside'
  const translateX = layout.radius * sinRad;
  const translateZ = -layout.radius * (1 - cosRad);
  const rotateYDeg = clamped * layout.stepDeg;
  const translateY = abs * 2.4;
  const scale = Math.max(0.58, 1.06 - abs * 0.075);

  const perspFactor =
    perspectiveDist / Math.max(460, perspectiveDist - translateZ);

  let opacity = 1 - Math.max(0, abs - 0.5) * 0.125;
  if (abs > 5.0) {
    opacity *= Math.max(0, 1 - (abs - 5.0) / 0.85);
  }
  opacity = Math.max(0, Math.min(1, opacity));

  const zIndex = Math.max(1, 70 - Math.round(abs * 8));
  const dimOpacity = Math.min(0.58, abs * 0.1);
  const blurOpacity =
    abs <= 0.35 ? 0 : Math.min(0.76, (abs - 0.35) * 0.22);
  const centerChromeOpacity = Math.max(0, Math.min(1, 1 - abs * 1.8));

  return {
    translateX,
    translateY,
    translateZ,
    perspFactor,
    scale,
    projectedX: translateX * perspFactor,
    projectedY: translateY * perspFactor,
    projectedScale: scale * perspFactor,
    rotateYDeg,
    zIndex,
    dimOpacity,
    opacity,
    blurOpacity,
    centerChromeOpacity,
  };
}
