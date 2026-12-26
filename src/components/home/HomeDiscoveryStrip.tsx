import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
  style?: object;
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
  style,
}: DiscoveryCardProps) {
  const { colors, fontScale } = useAppTheme();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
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
        <View style={[styles.badge, { backgroundColor: badgeBg }]}>
          <Ionicons name={badgeIcon} size={13} color={badgeIconColor} />
          <Text style={[styles.badgeText, { color: badgeTextColor }]}>
            {badgeText}
          </Text>
        </View>
        {rightSlot ?? (
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        )}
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
  isTablet: boolean;
  todayDateLabel: string;
  onOpenQqDaily30: () => void;
  onOpenQqDailySwipe: () => void;
  onOpenNeteaseDaily30: () => void;
  onOpenNeteaseDailySwipe: () => void;
  onOpenNeteaseHeart: () => void;
  onOpenNeteaseHeartSwipe: () => void;
}

/**
 * 首页专属发现入口条（无边框渐变卡）：
 * - QQ 音乐：每日推荐 30 首 + 多分类每日刷歌
 * - 网易云音乐：每日推荐 30 首 + 日推刷歌（私人漫游） + 红心推荐（心动模式 / 心动刷歌）
 */
export const HomeDiscoveryStrip = React.memo(function HomeDiscoveryStrip({
  showQq,
  showNetease,
  isTablet,
  todayDateLabel,
  onOpenQqDaily30,
  onOpenQqDailySwipe,
  onOpenNeteaseDaily30,
  onOpenNeteaseDailySwipe,
  onOpenNeteaseHeart,
  onOpenNeteaseHeartSwipe,
}: HomeDiscoveryStripProps) {
  const { colors } = useAppTheme();

  if (!showQq && !showNetease) return null;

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
            badgeText={`${todayDateLabel} · DAILY 30`}
            badgeTextColor={colors.isDark ? '#E0E7FF' : '#4338CA'}
            title="每日推荐 30 首"
            subtitle="QQ 音乐个性化日推 · 3D 专辑与列表畅听"
            onPress={onOpenQqDaily30}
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
            badgeText="DAILY SWIPE · 猜你喜欢"
            badgeTextColor={colors.isDark ? '#FCE7F3' : '#BE185D'}
            title="每日刷歌"
            subtitle="猜你喜欢 · 心情 · 场景 · 曲风多分类随心刷"
            onPress={onOpenQqDailySwipe}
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
              badgeText={`${todayDateLabel} · DAILY 30`}
              badgeTextColor={colors.isDark ? '#FFE4E6' : '#BE123C'}
              title="每日推荐 30 首"
              subtitle="网易云个性化日推 · 3D 专辑与排序列表"
              onPress={onOpenNeteaseDaily30}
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
              badgeText="DAILY SWIPE · 私人漫游"
              badgeTextColor={colors.isDark ? '#FFEDD5' : '#C2410C'}
              title="日推刷歌"
              subtitle="上滑无限漫游网易云日推电台"
              onPress={onOpenNeteaseDailySwipe}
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
              badgeText="HEART MODE · 网易云心动推荐"
              subtitle="基于你红心收藏的「我喜欢的音乐」实时延展心动歌单"
              style={styles.compactHeartCard}
            />
          ) : null}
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
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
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
