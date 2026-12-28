import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '@/theme/tokens';
import { scaledFont, useAppTheme } from '@/theme/useAppTheme';

interface DiscoveryCardProps {
  colorsGradient: [string, string];
  badgeBg: string;
  badgeIcon: keyof typeof Ionicons.glyphMap;
  badgeIconColor: string;
  badgeText: string;
  badgeTextColor: string;
  title: string;
  subtitle: string;
  onPress: () => void;
  rightSlot?: React.ReactNode;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

const DiscoveryCard = React.memo(function DiscoveryCard({
  colorsGradient,
  badgeBg,
  badgeIcon,
  badgeIconColor,
  badgeText,
  badgeTextColor,
  title,
  subtitle,
  onPress,
  rightSlot,
  compact = false,
  style,
}: DiscoveryCardProps) {
  const { colors, fontScale } = useAppTheme();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        compact && styles.cardCompact,
        style,
        pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] },
      ]}
    >
      <LinearGradient
        colors={colorsGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.topRow}>
        <View
          style={[
            styles.badge,
            compact && styles.badgeCompact,
            { backgroundColor: badgeBg },
          ]}
        >
          <Ionicons name={badgeIcon} size={compact ? 11 : 13} color={badgeIconColor} />
          <Text
            style={[
              styles.badgeText,
              compact && styles.badgeTextCompact,
              { color: badgeTextColor },
            ]}
            numberOfLines={1}
          >
            {badgeText}
          </Text>
        </View>
        {rightSlot !== undefined ? (
          rightSlot
        ) : !compact ? (
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        ) : null}
      </View>
      <Text
        style={[
          styles.title,
          { color: colors.textPrimary, fontSize: scaledFont(17, fontScale) },
        ]}
        numberOfLines={1}
      >
        {title}
      </Text>
      <Text
        style={[
          styles.subtitle,
          { color: colors.textSecondary, fontSize: scaledFont(12, fontScale) },
        ]}
        numberOfLines={1}
      >
        {subtitle}
      </Text>
    </Pressable>
  );
});

export interface HomeDiscoveryStripProps {
  showQq: boolean;
  showNetease: boolean;
  showKugou?: boolean;
  isTablet: boolean;
  todayDateLabel: string;
  onOpenQqDaily30: () => void;
  onOpenQqDailySwipe: () => void;
  onOpenNeteaseDaily30: () => void;
  onOpenNeteaseDailySwipe: () => void;
  onOpenNeteaseHeart: () => void;
  onOpenNeteaseHeartSwipe: () => void;
  onOpenKugouDaily30?: () => void;
  onOpenKugouDailySwipe?: () => void;
}

/**
 * 首页专属发现入口条（无边框渐变卡）：
 * - QQ 音乐：每日推荐 30 首 + 多分类每日刷歌
 * - 网易云音乐：每日推荐 30 首 + 日推刷歌（私人漫游） + 红心推荐（心动模式 / 心动刷歌）
 * - 酷狗音乐（登录后切换至酷狗时呈现）：每日推荐 30 首 + 每日刷歌
 */
export const HomeDiscoveryStrip = React.memo(function HomeDiscoveryStrip({
  showQq,
  showNetease,
  showKugou = false,
  isTablet,
  todayDateLabel,
  onOpenQqDaily30,
  onOpenQqDailySwipe,
  onOpenNeteaseDaily30,
  onOpenNeteaseDailySwipe,
  onOpenNeteaseHeart,
  onOpenNeteaseHeartSwipe,
  onOpenKugouDaily30,
  onOpenKugouDailySwipe,
}: HomeDiscoveryStripProps) {
  const { colors } = useAppTheme();

  if (!showQq && !showNetease && !showKugou) return null;

  const heartSwipeButton = (
    <Pressable
      onPress={(e) => {
        e.stopPropagation();
        onOpenNeteaseHeartSwipe();
      }}
      hitSlop={8}
      style={[
        styles.heartSwipeChip,
        {
          backgroundColor: colors.isDark
            ? 'rgba(255,255,255,0.16)'
            : 'rgba(219, 39, 119, 0.14)',
        },
      ]}
    >
      <Text
        style={[
          styles.heartSwipeChipText,
          { color: colors.isDark ? '#FFFFFF' : '#BE185D' },
        ]}
      >
        心动刷歌
      </Text>
    </Pressable>
  );

  const heartCardProps: Omit<DiscoveryCardProps, 'style' | 'badgeText' | 'subtitle'> = {
    colorsGradient: colors.isDark
      ? ['rgba(236, 72, 153, 0.34)', 'rgba(136, 19, 55, 0.50)']
      : ['rgba(236, 72, 153, 0.16)', 'rgba(244, 63, 94, 0.10)'],
    badgeBg: colors.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(219, 39, 119, 0.14)',
    badgeIcon: 'heart',
    badgeIconColor: colors.isDark ? '#F9A8D4' : '#DB2777',
    badgeTextColor: colors.isDark ? '#FCE7F3' : '#BE185D',
    title: '红心推荐',
    onPress: onOpenNeteaseHeart,
    rightSlot: heartSwipeButton,
  };

  return (
    <>
      {showQq ? (
        <View style={styles.row}>
          <DiscoveryCard
            colorsGradient={
              colors.isDark
                ? ['rgba(76, 108, 246, 0.34)', 'rgba(30, 41, 78, 0.52)']
                : ['rgba(99, 102, 241, 0.16)', 'rgba(59, 130, 246, 0.10)']
            }
            badgeBg={colors.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(79, 70, 229, 0.14)'}
            badgeIcon="sparkles"
            badgeIconColor={colors.isDark ? '#A5B4FC' : '#4F46E5'}
            badgeText={isTablet ? `${todayDateLabel} · DAILY 30` : `${todayDateLabel} · DAILY`}
            badgeTextColor={colors.isDark ? '#E0E7FF' : '#4338CA'}
            title="每日推荐 30 首"
            subtitle={isTablet ? 'QQ 音乐个性化日推 · 3D 专辑与列表畅听' : 'QQ 音乐专属日推'}
            onPress={onOpenQqDaily30}
            compact={!isTablet}
          />
          <DiscoveryCard
            colorsGradient={
              colors.isDark
                ? ['rgba(236, 72, 153, 0.30)', 'rgba(91, 33, 182, 0.44)']
                : ['rgba(236, 72, 153, 0.14)', 'rgba(139, 92, 246, 0.12)']
            }
            badgeBg={colors.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(219, 39, 119, 0.14)'}
            badgeIcon="radio"
            badgeIconColor={colors.isDark ? '#F9A8D4' : '#DB2777'}
            badgeText={isTablet ? 'DAILY SWIPE · 猜你喜欢' : '猜你喜欢'}
            badgeTextColor={colors.isDark ? '#FCE7F3' : '#BE185D'}
            title="每日刷歌"
            subtitle="上滑无限刷歌"
            onPress={onOpenQqDailySwipe}
            compact={!isTablet}
          />
        </View>
      ) : null}

      {showNetease ? (
        <View style={styles.neteaseSection}>
          <View style={styles.row}>
            <DiscoveryCard
              colorsGradient={
                colors.isDark
                  ? ['rgba(225, 29, 72, 0.34)', 'rgba(88, 28, 135, 0.48)']
                  : ['rgba(244, 63, 94, 0.16)', 'rgba(251, 113, 133, 0.10)']
              }
              badgeBg={colors.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(225, 29, 72, 0.14)'}
              badgeIcon="sparkles"
              badgeIconColor={colors.isDark ? '#FDA4AF' : '#E11D48'}
              badgeText={isTablet ? `${todayDateLabel} · DAILY 30` : `${todayDateLabel} · DAILY`}
              badgeTextColor={colors.isDark ? '#FFE4E6' : '#BE123C'}
              title="每日推荐 30 首"
              subtitle={isTablet ? '网易云个性化日推 · 3D 专辑与排序列表' : '网易云专属日推'}
              onPress={onOpenNeteaseDaily30}
              compact={!isTablet}
            />
            <DiscoveryCard
              colorsGradient={
                colors.isDark
                  ? ['rgba(249, 115, 22, 0.30)', 'rgba(154, 52, 18, 0.44)']
                  : ['rgba(249, 115, 22, 0.14)', 'rgba(251, 146, 60, 0.10)']
              }
              badgeBg={colors.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(234, 88, 12, 0.14)'}
              badgeIcon="radio"
              badgeIconColor={colors.isDark ? '#FDBA74' : '#EA580C'}
              badgeText={isTablet ? 'DAILY SWIPE · 私人漫游' : '私人漫游'}
              badgeTextColor={colors.isDark ? '#FFEDD5' : '#C2410C'}
              title="日推刷歌"
              subtitle="上滑无限刷歌"
              onPress={onOpenNeteaseDailySwipe}
              compact={!isTablet}
            />
            {isTablet ? (
              <DiscoveryCard
                {...heartCardProps}
                badgeText="HEART MODE · 心动"
                subtitle="基于红心歌单生成心动新歌"
              />
            ) : null}
          </View>
          {!isTablet ? (
            <DiscoveryCard
              {...heartCardProps}
              badgeText="心动模式 · 网易云"
              subtitle="基于你红心收藏的「我喜欢的音乐」实时延展"
              compact
              style={styles.compactHeartCard}
            />
          ) : null}
        </View>
      ) : null}

      {showKugou && onOpenKugouDaily30 && onOpenKugouDailySwipe ? (
        <View style={styles.row}>
          <DiscoveryCard
            colorsGradient={
              colors.isDark
                ? ['rgba(14, 165, 233, 0.34)', 'rgba(30, 58, 138, 0.50)']
                : ['rgba(14, 165, 233, 0.16)', 'rgba(59, 130, 246, 0.10)']
            }
            badgeBg={colors.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(2, 132, 199, 0.14)'}
            badgeIcon="sparkles"
            badgeIconColor={colors.isDark ? '#7DD3FC' : '#0284C7'}
            badgeText={isTablet ? `${todayDateLabel} · DAILY 30` : `${todayDateLabel} · DAILY`}
            badgeTextColor={colors.isDark ? '#E0F2FE' : '#0369A1'}
            title="每日推荐 30 首"
            subtitle={isTablet ? '酷狗音乐个性化日推 · 3D 专辑与列表畅听' : '酷狗专属日推'}
            onPress={onOpenKugouDaily30}
            compact={!isTablet}
          />
          <DiscoveryCard
            colorsGradient={
              colors.isDark
                ? ['rgba(16, 185, 129, 0.30)', 'rgba(6, 78, 59, 0.46)']
                : ['rgba(16, 185, 129, 0.14)', 'rgba(20, 184, 166, 0.10)']
            }
            badgeBg={colors.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(5, 150, 105, 0.14)'}
            badgeIcon="radio"
            badgeIconColor={colors.isDark ? '#6EE7B7' : '#059669'}
            badgeText={isTablet ? 'DAILY SWIPE · 酷狗' : '酷狗刷歌'}
            badgeTextColor={colors.isDark ? '#D1FAE5' : '#047857'}
            title="每日刷歌"
            subtitle="上滑无限刷歌"
            onPress={onOpenKugouDailySwipe}
            compact={!isTablet}
          />
        </View>
      ) : null}
    </>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  neteaseSection: {
    gap: theme.spacing.sm,
  },
  compactHeartCard: {
    flex: 0,
  },
  card: {
    flex: 1,
    minWidth: 0,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 15,
    gap: 6,
    overflow: 'hidden',
  },
  cardCompact: {
    paddingHorizontal: 13,
    paddingVertical: 13,
    borderRadius: 20,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
    flexShrink: 1,
    minWidth: 0,
  },
  badgeCompact: {
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3.5,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  badgeTextCompact: {
    fontSize: 10,
    letterSpacing: 0.1,
  },
  title: {
    fontWeight: '800',
    letterSpacing: -0.2,
    marginTop: 2,
  },
  subtitle: {
    fontWeight: '500',
  },
  heartSwipeChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  heartSwipeChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
