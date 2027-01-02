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
import { AlbumEdgeBackdrop } from '@/components/common/AlbumEdgeBackdrop';
import { AmbientBackdrop } from '@/components/common/AmbientBackdrop';
import { AmbientEdgeGlow } from '@/components/common/AmbientEdgeGlow';
import {
  OriginMotionView,
  type MotionPreset,
} from '@/components/common/OriginMotionView';
import { MiniPlayerBar } from '@/components/layout/MiniPlayerBar';
import { useResponsive } from '@/hooks/useResponsive';
import { usePlayerStore } from '@/store/playerStore';
import { useUiStore } from '@/store/uiStore';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

const RAIL_ITEM_SIZE = 58;
const BOTTOM_RAIL_ITEM_SIZE = 42;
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
    label: '我的',
    href: '/settings',
    icon: 'person-outline',
    activeIcon: 'person',
  },
];

function isMainGroupPath(p: string): boolean {
  return (
    p === '/' ||
    p === '/search' ||
    p.startsWith('/search/') ||
    p === '/settings' ||
    p.startsWith('/settings/') ||
    p.startsWith('/playlist/')
  );
}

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

  // 仅追踪 (main) 路由组内的主路径：打开 /player、/entity、/album-wall、/daily-swipe 等根级全屏模态页时，
  // 绝不覆盖底层主路径，避免从模态页返回歌单沉浸页时底部导航栏或迷你播放条异常闪现/残留。
  const isOnMainGroup = isMainGroupPath(pathname);
  const lastMainPathRef = useRef<string>(isOnMainGroup ? pathname : '/');
  if (isOnMainGroup) {
    lastMainPathRef.current = pathname;
  }
  const effectiveMainPath = lastMainPathRef.current;

  const activeKey = resolveActiveKey(effectiveMainPath);
  const activeNavIndex = Math.max(
    0,
    NAV_ITEMS.findIndex((item) => item.key === activeKey)
  );
  const activePlaylistOwnerId = useUiStore((s) => s.activePlaylistOwnerId);
  const hideMiniPlayerInPlaylist = useUiStore((s) => s.hideMiniPlayerInPlaylist);
  const playlistBackdrop = useUiStore((s) => s.playlistBackdrop);
  const isPlaylistImmersion =
    effectiveMainPath.startsWith('/playlist/') || activePlaylistOwnerId !== null;
  const showPlaylistBackdrop = isPlaylistImmersion && playlistBackdrop !== null;
  const showMiniPlayer = !(isPlaylistImmersion && hideMiniPlayerInPlaylist);

  const renderBackdropLayers = () => {
    // 歌单 / 每日推荐 / 最近播放沉浸页：由全屏壳层统一铺设动态氛围画布，
    // 贯穿左侧导航栏与右侧内容区，彻底消除平板侧边栏交界处的垂直色彩断层。
    if (showPlaylistBackdrop && playlistBackdrop) {
      return (
        <AmbientBackdrop
          artworkUri={playlistBackdrop.artworkUri}
          tintColor={playlistBackdrop.tintColor}
          auraColor={playlistBackdrop.auraColor}
          secondaryColor={playlistBackdrop.secondaryColor}
          intensity="carousel"
        />
      );
    }
    if (albumBackdropUri) {
      return (
        <>
          <AlbumEdgeBackdrop
            uri={albumBackdropUri}
            blurRadius={backgroundBlur}
            opacity={backgroundOpacity}
          />
          {/* 轻柔渐变降噪膜：压低高饱和/大字专辑封面的视觉噪点，让前景文字与 3D 专辑清晰浮出 */}
          <LinearGradient
            pointerEvents="none"
            colors={
              colors.isDark
                ? ['rgba(8, 10, 18, 0.34)', 'rgba(8, 10, 18, 0.24)', 'rgba(8, 10, 18, 0.44)']
                : ['rgba(255, 255, 255, 0.30)', 'rgba(255, 255, 255, 0.20)', 'rgba(255, 255, 255, 0.34)']
            }
            locations={[0, 0.48, 1]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFill}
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

  const playlistMiniPlayerBottom = Math.max(insets.bottom + 14, 22);

  const prevPathRef = useRef<string>(effectiveMainPath);
  const motionPreset: MotionPreset = useMemo(() => {
    const prevPath = prevPathRef.current;
    if (prevPath === effectiveMainPath) return 'none';
    // 切回常驻内存的主页直接 0ms 呈现，避免 Android 为整棵 3D 主页分配全屏离屏 alpha 缓冲导致掉帧
    if (effectiveMainPath === '/') return 'none';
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
    if (href === '/') {
      // 直接弹出栈顶回到常驻的 index 主页，避免 replace 销毁并重建整个主页
      if (router.canDismiss()) {
        router.dismissAll();
      } else {
        router.replace('/');
      }
      return;
    }
    if (pathname === '/') {
      // 从主页进入搜索/设置时压栈，保持主页在栈底存活
      router.push(href);
    } else {
      router.replace(href);
    }
  };

  const isImmersionGlassNav = showPlaylistBackdrop;
  const floatingNavBg = isImmersionGlassNav
    ? 'rgba(15, 20, 30, 0.42)'
    : colors.isDark
      ? 'rgba(18, 22, 34, 0.72)'
      : 'rgba(255, 255, 255, 0.76)';
  const floatingNavEdgeColors: [string, string, string] =
    isImmersionGlassNav || colors.isDark
      ? [
          'rgba(255, 255, 255, 0.16)',
          'rgba(255, 255, 255, 0.03)',
          'rgba(255, 255, 255, 0.09)',
        ]
      : [
          'rgba(255, 255, 255, 0.75)',
          'rgba(255, 255, 255, 0.10)',
          'rgba(180, 192, 214, 0.24)',
        ];
  const navInactiveIconColor =
    isImmersionGlassNav && !colors.isDark
      ? 'rgba(255, 255, 255, 0.76)'
      : colors.textSecondary;
  const navActiveBgColor =
    isImmersionGlassNav && !colors.isDark
      ? 'rgba(255, 255, 255, 0.22)'
      : colors.sidebarActiveBg;
  const navActiveIconColor =
    isImmersionGlassNav && !colors.isDark ? '#FFFFFF' : colors.sidebarActiveText;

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
        {isOnMainGroup ? <AmbientEdgeGlow /> : null}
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
                      backgroundColor: navActiveBgColor,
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
                      color={active ? navActiveIconColor : navInactiveIconColor}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        <View
          style={[
            styles.tabletMainColumn,
            {
              paddingTop: isPlaylistImmersion ? 0 : insets.top,
              paddingRight: isPlaylistImmersion ? 0 : insets.right,
            },
          ]}
        >
          <View style={[styles.contentSlot, isPlaylistImmersion && styles.immersionFrame]}>
            <OriginMotionView motionKey={effectiveMainPath} preset={motionPreset}>
              {children}
            </OriginMotionView>
          </View>
          {showMiniPlayer ? (
            <MiniPlayerBar
              bottomOffset={isPlaylistImmersion ? playlistMiniPlayerBottom : undefined}
            />
          ) : null}
        </View>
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
      {isOnMainGroup ? <AmbientEdgeGlow /> : null}
      <View style={styles.contentSlot}>
        <OriginMotionView motionKey={effectiveMainPath} preset={motionPreset}>
          {children}
        </OriginMotionView>
        {showMiniPlayer ? (
          <MiniPlayerBar
            bottomOffset={isPlaylistImmersion ? playlistMiniPlayerBottom : undefined}
          />
        ) : null}
      </View>

      {/* 歌单页底部仅保留悬空音乐播放卡片；其余页面显示手机底部悬浮导轨 */}
      {!isPlaylistImmersion ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.bottomRailOuter,
            {
            paddingBottom: Math.max(insets.bottom, 6) + 4,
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
                    size={22}
                    color={active ? colors.sidebarActiveText : colors.textSecondary}
                  />
                </Pressable>
              );
            })}
          </View>
        </View>
        </View>
      ) : null}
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
    paddingTop: 4,
    alignItems: 'center',
    zIndex: 2,
  },
  bottomRailCard: {
    width: '100%',
    maxWidth: 420,
    height: 50,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    overflow: 'hidden',
    position: 'relative',
    ...theme.shadows.float,
  },
  bottomRailNavList: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 36,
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
});
