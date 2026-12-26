import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientEdgeGlow } from '@/components/common/AmbientEdgeGlow';
import {
  OriginMotionView,
  type MotionPreset,
} from '@/components/common/OriginMotionView';
import { MiniPlayerBar } from '@/components/layout/MiniPlayerBar';
import { useResponsive } from '@/hooks/useResponsive';
import { usePlayerStore } from '@/store/playerStore';
import { THEME_PALETTES } from '@/theme/palettes';
import { playerOverlayProgress } from '@/theme/playerTransition';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { getOptimizedCoverUrl } from '@/utils/mediaHelpers';

const RAIL_ITEM_SIZE = 58;
const BOTTOM_RAIL_ITEM_SIZE = 50;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const OBSIDIAN_STARFIELD = require('../../../assets/backgrounds/obsidian-starfield.jpg');

interface NavItem {
  key: 'library' | 'search' | 'settings';
  label: string;
  href: '/' | '/search' | '/settings';
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}

const NAV_ITEMS: NavItem[] = [
  {
    key: 'library',
    label: '音乐',
    href: '/',
    icon: 'musical-notes-outline',
    activeIcon: 'musical-notes',
  },
  {
    key: 'search',
    label: '搜索',
    href: '/search',
    icon: 'search-outline',
    activeIcon: 'search',
  },
  {
    key: 'settings',
    label: '设置',
    href: '/settings',
    icon: 'extension-puzzle-outline',
    activeIcon: 'extension-puzzle',
  },
];

function resolveActiveKey(pathname: string): NavItem['key'] {
  if (pathname.startsWith('/search')) return 'search';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'library';
}

function getRouteOrder(pathname: string): number {
  if (pathname.startsWith('/playlist/')) return 10;
  if (pathname.startsWith('/search')) return 1;
  if (pathname.startsWith('/settings')) return 2;
  return 0;
}

interface ResponsiveShellProps {
  children: React.ReactNode;
}

/**
 * 极简平板无文字纯图标导轨壳层：
 * - >= 600dp：82dp 极窄左侧导轨，去除顶部图标与文字标签，纯大图标居中排版 + 液滴流水状下滑选中动效
 * - < 600dp（分屏/小窗）：自动退化为底部导航栏
 */
export function ResponsiveShell({ children }: ResponsiveShellProps) {
  const { isTablet, height } = useResponsive();
  const isShortLandscapeSidebar = isTablet && height < 520;
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const {
    paletteId,
    customBackgroundUri,
    useAlbumBackground,
    backgroundBlur,
    backgroundOpacity,
    colors,
    setThemePalette,
  } = useAppTheme();
  const currentTrackCover = usePlayerStore((s) => s.currentTrack?.coverUrl);

  const albumBackdropUri =
    useAlbumBackground && currentTrackCover ? currentTrackCover : null;

  const backgroundSource = albumBackdropUri
    ? null
    : customBackgroundUri
      ? { uri: customBackgroundUri }
      : paletteId === 'obsidian'
        ? OBSIDIAN_STARFIELD
        : null;

  const hasAnyBackdrop = Boolean(albumBackdropUri || backgroundSource);

  const albumBackdropBlurUri = useMemo(
    () => (albumBackdropUri ? getOptimizedCoverUrl(albumBackdropUri, 60) : null),
    [albumBackdropUri]
  );

  const renderBackdropLayers = () => {
    if (albumBackdropUri) {
      return (
        <>
          {/* 底层：用极小缩略图高强度柔焦延伸，自然填满屏幕两侧空白并大幅降低 GPU 填充开销 */}
          <Image
            source={{ uri: albumBackdropBlurUri || albumBackdropUri }}
            blurRadius={
              Platform.OS === 'web'
                ? Math.max(26, backgroundBlur + 20)
                : Math.max(16, Math.min(28, backgroundBlur + 10))
            }
            resizeMode="cover"
            resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: Math.min(1, backgroundOpacity * 0.86),
                transform: [{ scale: 1.12 }],
              },
            ]}
          />
          {/* 中层：完整居中呈现当前专辑封面，零裁剪、零拉伸、保持原始正方形比例 */}
          <Image
            source={{ uri: albumBackdropUri }}
            blurRadius={backgroundBlur}
            resizeMode="contain"
            resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
            style={[StyleSheet.absoluteFill, { opacity: backgroundOpacity }]}
          />
        </>
      );
    }
    if (backgroundSource) {
      return (
        <Image
          source={backgroundSource}
          blurRadius={backgroundBlur}
          resizeMode="cover"
          resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
          style={[StyleSheet.absoluteFill, { opacity: backgroundOpacity }]}
        />
      );
    }
    return null;
  };

  // 全屏播放页 (/player) 与主界面共享 playerOverlayProgress 物理动画值：
  // 打开/关闭/跟手下拉播放页时，主界面不再触发独立的二次转场，而是与播放页逐帧同步浮现与聚焦。
  const lastMainPathRef = useRef<string>(pathname === '/player' ? '/' : pathname);
  if (pathname !== '/player') {
    lastMainPathRef.current = pathname;
  }
  const effectiveMainPath = lastMainPathRef.current;

  const activeKey = resolveActiveKey(effectiveMainPath);
  const activeNavIndex = Math.max(
    0,
    NAV_ITEMS.findIndex((item) => item.key === activeKey)
  );
  const isPlaylistImmersion = effectiveMainPath.startsWith('/playlist/');

  // 仅保留轻微纵深微缩放，不再把主界面压暗或叠加暗遮罩，彻底消除退出播放页时的短暂暗淡闪烁
  const coupledMainTranslateY = playerOverlayProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 14],
  });
  const coupledMainScale = playerOverlayProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.975],
  });

  useEffect(() => {
    if (pathname !== '/player') {
      playerOverlayProgress.stopAnimation();
      playerOverlayProgress.setValue(0);
    }
  }, [pathname]);

  // 动态记录平板侧边栏 Y 坐标与手机底栏 X 坐标，分别驱动垂直 / 水平液滴流水状滑落动效
  const [slotYs, setSlotYs] = useState<Record<number, number>>({});
  const [slotXs, setSlotXs] = useState<Record<number, number>>({});
  const indicatorReadyRef = useRef(false);
  const bottomIndicatorReadyRef = useRef(false);
  const prevIndexRef = useRef(activeNavIndex);
  const bottomPrevIndexRef = useRef(activeNavIndex);

  // 单一液态圆（平板垂直 + 手机水平）：位置 + 体积守恒拉伸与表面张力果冻回弹
  const mainY = useRef(new Animated.Value(0)).current;
  const mainScaleY = useRef(new Animated.Value(1)).current;
  const mainScaleX = useRef(new Animated.Value(1)).current;

  const bottomMainX = useRef(new Animated.Value(0)).current;
  const bottomScaleX = useRef(new Animated.Value(1)).current;
  const bottomScaleY = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const targetY = slotYs[activeNavIndex];
    if (targetY === undefined) return;

    if (!indicatorReadyRef.current) {
      indicatorReadyRef.current = true;
      prevIndexRef.current = activeNavIndex;
      mainY.setValue(targetY);
      return;
    }

    const prevIndex = prevIndexRef.current;
    // 屏幕旋转导致槽位坐标变化（但选中项未变）时直接对齐，不触发弹跳拉伸
    if (prevIndex === activeNavIndex) {
      mainY.stopAnimation();
      mainY.setValue(targetY);
      return;
    }
    prevIndexRef.current = activeNavIndex;
    const stepSpan = Math.max(1, Math.abs(activeNavIndex - prevIndex));
    const stretchY = stepSpan > 1 ? 1.44 : 1.28;
    const pinchX = stepSpan > 1 ? 0.72 : 0.8;

    mainY.stopAnimation();
    mainScaleY.stopAnimation();
    mainScaleX.stopAnimation();

    Animated.parallel([
      // 整个圆如液滴般顺滑流动到位
      Animated.spring(mainY, {
        toValue: targetY,
        stiffness: 145,
        damping: 18,
        mass: 1.05,
        useNativeDriver: true,
      }),
      // 纵轴：液态拉长 -> 到位柔和压扁 -> 水面张力微颤回弹
      Animated.sequence([
        Animated.timing(mainScaleY, {
          toValue: stretchY,
          duration: 155,
          easing: Easing.bezier(0.22, 0.8, 0.36, 1),
          useNativeDriver: true,
        }),
        Animated.timing(mainScaleY, {
          toValue: 0.89,
          duration: 125,
          easing: Easing.bezier(0.4, 0, 0.2, 1),
          useNativeDriver: true,
        }),
        Animated.spring(mainScaleY, {
          toValue: 1,
          stiffness: 190,
          damping: 11,
          mass: 0.9,
          useNativeDriver: true,
        }),
      ]),
      // 横轴：体积守恒同步收腰 -> 到位微胀 -> 液态回正
      Animated.sequence([
        Animated.timing(mainScaleX, {
          toValue: pinchX,
          duration: 155,
          easing: Easing.bezier(0.22, 0.8, 0.36, 1),
          useNativeDriver: true,
        }),
        Animated.timing(mainScaleX, {
          toValue: 1.11,
          duration: 125,
          easing: Easing.bezier(0.4, 0, 0.2, 1),
          useNativeDriver: true,
        }),
        Animated.spring(mainScaleX, {
          toValue: 1,
          stiffness: 190,
          damping: 11,
          mass: 0.9,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [activeNavIndex, slotYs, mainY, mainScaleY, mainScaleX]);

  useEffect(() => {
    const targetX = slotXs[activeNavIndex];
    if (targetX === undefined) return;

    if (!bottomIndicatorReadyRef.current) {
      bottomIndicatorReadyRef.current = true;
      bottomPrevIndexRef.current = activeNavIndex;
      bottomMainX.setValue(targetX);
      return;
    }

    const prevIndex = bottomPrevIndexRef.current;
    if (prevIndex === activeNavIndex) {
      bottomMainX.stopAnimation();
      bottomMainX.setValue(targetX);
      return;
    }
    bottomPrevIndexRef.current = activeNavIndex;
    const stepSpan = Math.max(1, Math.abs(activeNavIndex - prevIndex));
    const stretchX = stepSpan > 1 ? 1.44 : 1.28;
    const pinchY = stepSpan > 1 ? 0.72 : 0.8;

    bottomMainX.stopAnimation();
    bottomScaleX.stopAnimation();
    bottomScaleY.stopAnimation();

    Animated.parallel([
      Animated.spring(bottomMainX, {
        toValue: targetX,
        stiffness: 145,
        damping: 18,
        mass: 1.05,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(bottomScaleX, {
          toValue: stretchX,
          duration: 155,
          easing: Easing.bezier(0.22, 0.8, 0.36, 1),
          useNativeDriver: true,
        }),
        Animated.timing(bottomScaleX, {
          toValue: 0.89,
          duration: 125,
          easing: Easing.bezier(0.4, 0, 0.2, 1),
          useNativeDriver: true,
        }),
        Animated.spring(bottomScaleX, {
          toValue: 1,
          stiffness: 190,
          damping: 11,
          mass: 0.9,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(bottomScaleY, {
          toValue: pinchY,
          duration: 155,
          easing: Easing.bezier(0.22, 0.8, 0.36, 1),
          useNativeDriver: true,
        }),
        Animated.timing(bottomScaleY, {
          toValue: 1.11,
          duration: 125,
          easing: Easing.bezier(0.4, 0, 0.2, 1),
          useNativeDriver: true,
        }),
        Animated.spring(bottomScaleY, {
          toValue: 1,
          stiffness: 190,
          damping: 11,
          mass: 0.9,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [activeNavIndex, slotXs, bottomMainX, bottomScaleX, bottomScaleY]);

  const cyclePalette = () => {
    const idx = THEME_PALETTES.findIndex((p) => p.id === paletteId);
    const next = THEME_PALETTES[(idx + 1) % THEME_PALETTES.length];
    void setThemePalette(next.id);
  };
  const currentPaletteMeta =
    THEME_PALETTES.find((p) => p.id === paletteId) ?? THEME_PALETTES[0];

  const prevPathRef = useRef<string>(effectiveMainPath);
  const motionPreset: MotionPreset = useMemo(() => {
    const prevPath = prevPathRef.current;
    if (prevPath === effectiveMainPath) return 'none';
    if (effectiveMainPath.startsWith('/playlist/')) return 'zoomRise';
    return 'blurFocus';
  }, [effectiveMainPath]);

  useEffect(() => {
    prevPathRef.current = effectiveMainPath;
  }, [effectiveMainPath]);

  const navigate = (href: NavItem['href']) => {
    if (
      (href === '/' && activeKey === 'library' && pathname === '/') ||
      (href !== '/' && pathname === href)
    ) {
      return;
    }
    router.replace(href);
  };

  const floatingNavBg = colors.isDark
    ? 'rgba(18, 22, 34, 0.72)'
    : 'rgba(255, 255, 255, 0.76)';
  const floatingNavEdgeColors: [string, string, string] = colors.isDark
    ? [
        'rgba(255, 255, 255, 0.14)',
        'rgba(255, 255, 255, 0.02)',
        'rgba(255, 255, 255, 0.08)',
      ]
    : [
        'rgba(255, 255, 255, 0.75)',
        'rgba(255, 255, 255, 0.10)',
        'rgba(180, 192, 214, 0.24)',
      ];

  if (isTablet) {
    return (
      <LinearGradient
        colors={colors.canvasGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.tabletRoot}
      >
        {renderBackdropLayers()}
        {/* 四边氛围灯效置于背景之上、所有交互 UI 之下，避免覆盖底部播放条与左侧色点 */}
        {pathname !== '/player' ? <AmbientEdgeGlow /> : null}
        <View
          style={[
            styles.sidebarOuter,
            {
              paddingTop:
                insets.top + (isShortLandscapeSidebar ? theme.spacing.sm : theme.spacing.lg),
              paddingBottom:
                insets.bottom + (isShortLandscapeSidebar ? theme.spacing.sm : theme.spacing.md),
              paddingLeft: Math.max(insets.left, 0) + 10,
            },
          ]}
        >
          {/* 平板左侧悬浮半透明玻璃圆角卡片导轨（与底部播放条同款质感） */}
          <View
            style={[
              styles.sidebarCard,
              {
                backgroundColor: floatingNavBg,
                paddingVertical: isShortLandscapeSidebar ? 12 : 18,
              },
            ]}
          >
            <LinearGradient
              pointerEvents="none"
              colors={floatingNavEdgeColors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            {/* 纯图标居中导轨：无顶部图标、无文字标签，单一液态圆顺滑流动 */}
            <View
              style={[
                styles.railNavList,
                isShortLandscapeSidebar && styles.railNavListCompact,
              ]}
            >
              {slotYs[activeNavIndex] !== undefined ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.dropletMain,
                    {
                      backgroundColor: colors.sidebarActiveBg,
                      transform: [
                        { translateY: mainY },
                        { scaleX: mainScaleX },
                        { scaleY: mainScaleY },
                      ],
                    },
                  ]}
                />
              ) : null}

              {NAV_ITEMS.map((item, idx) => {
                const active = activeKey === item.key;
                return (
                  <Pressable
                    key={item.key}
                    onLayout={(e) => {
                      const y = e.nativeEvent.layout.y;
                      setSlotYs((prev) =>
                        prev[idx] === y ? prev : { ...prev, [idx]: y }
                      );
                    }}
                    style={({ pressed }) => [
                      styles.railItem,
                      pressed && !active && { backgroundColor: colors.surfaceSubtle },
                    ]}
                    onPress={() => navigate(item.href)}
                    accessibilityLabel={item.label}
                  >
                    <Ionicons
                      name={active ? item.activeIcon : item.icon}
                      size={26}
                      color={active ? colors.sidebarActiveText : colors.textSecondary}
                    />
                  </Pressable>
                );
              })}
            </View>

            {/* 底部 2x2 黑曜棱镜快捷色点 */}
            <View style={styles.quickPaletteGrid}>
              {THEME_PALETTES.map((p) => {
                const selected = p.id === paletteId;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => void setThemePalette(p.id)}
                    accessibilityLabel={`切换主题：${p.name}`}
                    style={[
                      styles.quickDotOuter,
                      selected && { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <View
                      style={[
                        styles.quickDotInner,
                        { backgroundColor: p.previewCanvas },
                      ]}
                    >
                      <View
                        style={[
                          styles.quickDotAccent,
                          { backgroundColor: p.previewAccent },
                        ]}
                      />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        <Animated.View
          style={[
            styles.tabletMainColumn,
            {
              paddingTop: isPlaylistImmersion ? 0 : insets.top,
              paddingRight: isPlaylistImmersion ? 0 : insets.right,
              transform: [
                { translateY: coupledMainTranslateY },
                { scale: coupledMainScale },
              ],
            },
          ]}
        >
          <View style={[styles.contentSlot, isPlaylistImmersion && styles.immersionFrame]}>
            <OriginMotionView motionKey={effectiveMainPath} preset={motionPreset}>
              {children}
            </OriginMotionView>
          </View>
          <MiniPlayerBar />
        </Animated.View>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.compactRoot, { paddingTop: isPlaylistImmersion ? 0 : insets.top }]}
    >
      {renderBackdropLayers()}
      {pathname !== '/player' ? <AmbientEdgeGlow /> : null}
      <Animated.View
        style={[
          styles.contentSlot,
          {
            transform: [
              { translateY: coupledMainTranslateY },
              { scale: coupledMainScale },
            ],
          },
        ]}
      >
        <OriginMotionView motionKey={effectiveMainPath} preset={motionPreset}>
          {children}
        </OriginMotionView>
        <MiniPlayerBar />
      </Animated.View>

      {/* 手机底部悬浮半透明圆角卡片导轨：与底部播放条同款柔和玻璃质感 + 单一液态圆水平果冻滑移 */}
      <View
        pointerEvents="box-none"
        style={[
          styles.bottomRailOuter,
          {
            paddingBottom: Math.max(insets.bottom, 8) + 6,
          },
        ]}
      >
        <View
          style={[
            styles.bottomRailCard,
            { backgroundColor: floatingNavBg },
          ]}
        >
          <LinearGradient
            pointerEvents="none"
            colors={floatingNavEdgeColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.bottomRailSpacer} />

          <View style={styles.bottomRailNavList}>
            {slotXs[activeNavIndex] !== undefined ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.bottomDropletMain,
                  {
                    backgroundColor: colors.sidebarActiveBg,
                    transform: [
                      { translateX: bottomMainX },
                      { scaleX: bottomScaleX },
                      { scaleY: bottomScaleY },
                    ],
                  },
                ]}
              />
            ) : null}

            {NAV_ITEMS.map((item, idx) => {
              const active = activeKey === item.key;
              return (
                <Pressable
                  key={item.key}
                  onLayout={(e) => {
                    const x = e.nativeEvent.layout.x;
                    setSlotXs((prev) =>
                      prev[idx] === x ? prev : { ...prev, [idx]: x }
                    );
                  }}
                  style={({ pressed }) => [
                    styles.bottomRailItem,
                    pressed && !active && { backgroundColor: colors.surfaceSubtle },
                  ]}
                  onPress={() => navigate(item.href)}
                  accessibilityLabel={item.label}
                >
                  <Ionicons
                    name={active ? item.activeIcon : item.icon}
                    size={24}
                    color={active ? colors.sidebarActiveText : colors.textSecondary}
                  />
                </Pressable>
              );
            })}
          </View>

          <View style={styles.bottomRailRightSlot}>
            <Pressable
              onPress={cyclePalette}
              accessibilityLabel={`切换主题：当前 ${currentPaletteMeta.name}`}
              style={({ pressed }) => [
                styles.bottomPaletteDotBtn,
                pressed && { backgroundColor: colors.accentSoft },
              ]}
            >
              <View
                style={[
                  styles.quickDotInner,
                  { backgroundColor: currentPaletteMeta.previewCanvas },
                ]}
              >
                <View
                  style={[
                    styles.quickDotAccent,
                    { backgroundColor: currentPaletteMeta.previewAccent },
                  ]}
                />
              </View>
            </Pressable>
          </View>
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  tabletRoot: {
    flex: 1,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  sidebarOuter: {
    width: theme.layout.sidebarWidth,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  sidebarCard: {
    flex: 1,
    width: 66,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 5,
    overflow: 'hidden',
    position: 'relative',
    ...theme.shadows.float,
  },
  railNavList: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 36,
    position: 'relative',
  },
  railNavListCompact: {
    gap: 14,
  },
  dropletMain: {
    position: 'absolute',
    top: 0,
    width: RAIL_ITEM_SIZE,
    height: RAIL_ITEM_SIZE,
    borderRadius: RAIL_ITEM_SIZE / 2,
  },
  railItem: {
    width: RAIL_ITEM_SIZE,
    height: RAIL_ITEM_SIZE,
    borderRadius: RAIL_ITEM_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPaletteGrid: {
    width: 60,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6,
  },
  quickDotOuter: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickDotInner: {
    width: 17,
    height: 17,
    borderRadius: 8.5,
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  quickDotAccent: {
    width: 8.5,
    height: 8.5,
    borderTopLeftRadius: 4,
  },
  tabletMainColumn: {
    flex: 1,
    position: 'relative',
    zIndex: 2,
  },
  immersionFrame: {
    overflow: 'hidden',
  },
  compactRoot: {
    flex: 1,
  },
  contentSlot: {
    flex: 1,
    position: 'relative',
    zIndex: 2,
  },
  bottomRailOuter: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: 6,
    alignItems: 'center',
    zIndex: 2,
  },
  bottomRailCard: {
    width: '100%',
    maxWidth: 460,
    height: 58,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    overflow: 'hidden',
    position: 'relative',
    ...theme.shadows.float,
  },
  bottomRailSpacer: {
    width: 38,
  },
  bottomRailNavList: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
    position: 'relative',
  },
  bottomDropletMain: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: BOTTOM_RAIL_ITEM_SIZE,
    height: BOTTOM_RAIL_ITEM_SIZE,
    borderRadius: BOTTOM_RAIL_ITEM_SIZE / 2,
  },
  bottomRailItem: {
    width: BOTTOM_RAIL_ITEM_SIZE,
    height: BOTTOM_RAIL_ITEM_SIZE,
    borderRadius: BOTTOM_RAIL_ITEM_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomRailRightSlot: {
    width: 38,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  bottomPaletteDotBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
