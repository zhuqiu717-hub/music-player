import { Easing } from 'react-native';

/**
 * 参考 vivo OriginOS 5 / OriginOS 6 原子动效（Atomic Animation）物理参数集：
 * - 以真实弹簧动力学（stiffness / damping / mass）替代机械线性动画
 * - 切歌采用更从容的非线性缓动与更强物理重量感，视觉流畅且不显仓促
 */
export const originMotion = {
  /** 主页面切换、播放页展开/收起：稳健优雅阻尼，收尾干脆不拖沓 */
  pageSpring: {
    stiffness: 215,
    damping: 26,
    mass: 1,
    useNativeDriver: true,
  },
  /** 新专辑封面从下方浮现：放慢节奏并加重质量感，呈现丝滑非线性渐停 */
  albumLiftSpring: {
    stiffness: 88,
    damping: 19,
    mass: 1.38,
    useNativeDriver: true,
  },
  /** 按压回弹 / 胶囊控件微交互 */
  tactileSpring: {
    stiffness: 320,
    damping: 24,
    mass: 0.85,
    useNativeDriver: true,
  },
  /** 播放/暂停专辑封面呼吸缩放弹簧：柔和有质量感，不生硬抽动 */
  playBreathSpring: {
    stiffness: 108,
    damping: 18,
    mass: 1.18,
    useNativeDriver: true,
  },
  /** 侧栏选中高亮胶囊物理滑移弹簧 */
  sidebarIndicatorSpring: {
    stiffness: 215,
    damping: 24,
    mass: 0.96,
    useNativeDriver: true,
  },
  /** 选歌页曲目标题与歌手非线性上浮淡入曲线 */
  captionSwapTiming: {
    duration: 380,
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    useNativeDriver: true,
  },
  /** 旧专辑左移渐隐退出曲线：720ms 非线性惯性缓动（轻蓄势 -> 柔滑加速 -> 丝滑缓停） */
  albumExitTiming: {
    duration: 720,
    easing: Easing.bezier(0.32, 0.04, 0.14, 1),
    useNativeDriver: true,
  },
  /** 新专辑切歌延迟错峰，让旧封面先启动左移再由下方缓缓浮出 */
  albumLiftDelayMs: 115,
  /** 歌词行高亮缓冲曲线（紧凑跟手，精准踩拍不拖滞） */
  lyricBufferTiming: {
    duration: 200,
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    useNativeDriver: true,
  },
  /** 歌词列表自定义 RAF 惯性缓动时长（毫秒） */
  lyricScrollDurationMs: 300,
  /** 氛围背景切换交叉淡变时长（配合慢节奏切歌水彩般交融） */
  backdropFadeMs: 880,
  /** 递进微差延迟（毫秒） */
  staggerMs: 65,
} as const;
