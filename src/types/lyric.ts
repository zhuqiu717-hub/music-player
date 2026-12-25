export type LyricMode = 'lyrics' | 'instrumental';

export interface LyricWordToken {
  /** 词/字开始时间（毫秒） */
  startMs: number;
  /** 词/字结束时间（毫秒） */
  endMs: number;
  /** 词/字文本 */
  text: string;
}

export interface LyricLine {
  /** 主轴时间戳（毫秒） */
  timeMs: number;
  /** 该行预计结束时间（毫秒，供逐字柔光扫过计算） */
  endTimeMs?: number;
  /** 原文文本（空白间奏行为空字符串） */
  text: string;
  /** 若包含逐字增强时间戳（如 <00:33.20>Look），保留精确词级时间轴 */
  words?: LyricWordToken[];
  /** 对齐后的中文翻译（可选） */
  translation?: string;
  /** 对齐后的罗马音/音译（可选） */
  romanization?: string;
  /** 是否为空白间奏行 */
  isInterlude?: boolean;
}

export interface ParsedLyric {
  /** 歌词模式：常规有词态 / 纯音乐态 */
  mode: LyricMode;
  /** 按时间戳升序排列的歌词行（主轴为原文） */
  lines: LyricLine[];
  /** 是否存在有效中文翻译轨 */
  hasTranslation: boolean;
  /** 是否存在有效罗马音轨 */
  hasRomanization: boolean;
  /** 若为纯音乐模式，给出简明原因（便于调试与展示） */
  instrumentalReason?: 'flag' | 'empty' | 'placeholder';
  /** 纯音乐占位文案（如「纯音乐，请欣赏」） */
  placeholderText?: string;
}

export interface LyricDisplayPreferences {
  showTranslation: boolean;
  showRomanization: boolean;
}
