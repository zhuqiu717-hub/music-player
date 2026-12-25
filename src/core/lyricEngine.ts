import type {
  LyricDisplayPreferences,
  LyricLine,
  LyricWordToken,
  ParsedLyric,
} from '@/types/lyric';
import type { LyricData } from '@/types/plugin';

/** 默认翻译/罗马音与原文时间戳容差（±80ms） */
export const DEFAULT_ALIGNMENT_TOLERANCE_MS = 80;

/** 末句或超长间隔时的单行默认演唱估算时长 */
const DEFAULT_LINE_DURATION_MS = 4500;
const MAX_ESTIMATED_LINE_DURATION_MS = 8000;

/** 匹配常见纯音乐占位提示词 */
const INSTRUMENTAL_PLACEHOLDER_PATTERNS: RegExp[] = [
  /纯音乐/,
  /没有填词/,
  /无歌词/,
  /纯伴奏/,
  /请欣赏/,
  /\binstrumental\b/i,
  /\bno\s+lyrics?\b/i,
];

/**
 * 匹配单个 LRC 时间戳：
 * - 分支 1：[hh:mm:ss.xx] / [hh:mm:ss.xxx]
 * - 分支 2：[mm:ss] / [mm:ss.xx] / [mm:ss.xxx] / [mm:ss:xx]（兼容 QQ/网易常见冒号厘秒格式）
 */
const TIMESTAMP_TAG_REGEX =
  /\[(?:(\d+):(\d{2}):(\d{2})\.(\d{1,3})|(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?)\]/g;

/** 匹配增强型逐字时间戳：<mm:ss.xx> 或 <mm:ss.xxx> */
const WORD_TAG_REGEX = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;

/** 匹配全局 offset 标签：[offset:+500] 或 [offset:-200] */
const OFFSET_TAG_REGEX = /^\[offset:\s*([+-]?\d+)\s*\]$/i;

/** 匹配纯元信息标签（如 [ti:], [ar:], [al:], [by:]） */
const META_TAG_REGEX = /^\[[a-zA-Z]{2,}:[^\]]*\]$/;

interface RawTimedLine {
  timeMs: number;
  endTimeMs?: number;
  text: string;
  words?: LyricWordToken[];
  isInterlude: boolean;
}

const YRC_LINE_REGEX = /^\[(\d+),\s*(\d+)\](.*)$/;
// 允许词内包含普通括号如 (Yeah)，直到下一个 (start,dur,0) 标记或行尾
const YRC_WORD_REGEX = /\((\d+),\s*(\d+),\s*\d+\)([\s\S]*?)(?=\(\d+,\s*\d+,\s*\d+\)|$)/g;

/**
 * 解析逐字 YRC 歌词格式：
 * - 支持 `[lineStartMs,lineDurMs](wordStartMs,wordDurMs,0)字`
 * - 兼容首部 JSON 元信息行 `{"t":0,"c":[{"tx":"作词"}]}`
 */
export function parseYrcTrack(raw?: string): RawTimedLine[] {
  if (!raw || !raw.trim()) return [];
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const parsed: RawTimedLine[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const obj = JSON.parse(trimmed) as { t?: number; c?: Array<{ tx?: string }> };
        if (typeof obj.t === 'number' && Array.isArray(obj.c)) {
          const text = obj.c.map((c) => c.tx || '').join('').trim();
          if (text) {
            parsed.push({ timeMs: Math.max(0, obj.t), text, isInterlude: false });
          }
        }
      } catch {
        // 忽略非法 JSON 行
      }
      continue;
    }

    const match = YRC_LINE_REGEX.exec(trimmed);
    if (!match) continue;

    const lineStartMs = Math.max(0, Number(match[1]) || 0);
    const lineDurMs = Math.max(200, Number(match[2]) || 0);
    const body = match[3] || '';
    const words: LyricWordToken[] = [];

    YRC_WORD_REGEX.lastIndex = 0;
    let wm: RegExpExecArray | null;
    while ((wm = YRC_WORD_REGEX.exec(body)) !== null) {
      const ws = Math.max(0, Number(wm[1]) || 0);
      const wd = Math.max(40, Number(wm[2]) || 40);
      const tx = wm[3] || '';
      if (tx) {
        words.push({ startMs: ws, endMs: ws + wd, text: tx });
      }
    }

    const text = (
      words.length > 0
        ? words.map((w) => w.text).join('')
        : body.replace(/\(\d+,\s*\d+,\s*\d+\)/g, '').replace(/<[^>]+>/g, '')
    ).trim();

    if (text) {
      parsed.push({
        timeMs: lineStartMs,
        endTimeMs: lineStartMs + lineDurMs,
        text,
        words: words.length > 0 ? words : undefined,
        isInterlude: false,
      });
    }
  }

  parsed.sort((a, b) => a.timeMs - b.timeMs);
  return parsed;
}

function normalizeLyricMatchText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s.,!?~'"`·…\-()[\]{}，。！？、：「」『』]/g, '');
}

function parseFractionToMs(fraction?: string): number {
  if (!fraction) return 0;
  if (fraction.length === 1) return Number(fraction) * 100;
  if (fraction.length === 2) return Number(fraction) * 10;
  return Number(fraction.slice(0, 3));
}

/**
 * 解析单行内可能存在的增强型逐字时间戳（如 `<00:33.00>Look <00:33.60>at`）。
 * 返回剥离标签后的纯文本与词级时间数组。
 */
function parseEnhancedWords(
  rawContent: string,
  lineStartMs: number,
  offsetMs: number
): { plainText: string; words?: LyricWordToken[] } {
  WORD_TAG_REGEX.lastIndex = 0;
  const matches: Array<{ index: number; endIndex: number; timeMs: number }> = [];
  let m: RegExpExecArray | null;

  while ((m = WORD_TAG_REGEX.exec(rawContent)) !== null) {
    const minutes = Number(m[1]);
    const seconds = Number(m[2]);
    const ms = parseFractionToMs(m[3]);
    matches.push({
      index: m.index,
      endIndex: m.index + m[0].length,
      timeMs: Math.max(0, minutes * 60_000 + seconds * 1000 + ms + offsetMs),
    });
  }

  if (matches.length === 0) {
    return { plainText: rawContent.trim() };
  }

  const tokens: LyricWordToken[] = [];
  let plain = '';

  // 若第一个标签之前有非空前置文字，以行起点作为其开始时间（避免纯空格 token 破坏索引对齐）
  if (matches[0].index > 0) {
    const prefix = rawContent.slice(0, matches[0].index);
    if (prefix.trim().length > 0) {
      plain += prefix;
      tokens.push({
        startMs: lineStartMs,
        endMs: Math.max(lineStartMs + 120, matches[0].timeMs),
        text: prefix,
      });
    }
  }

  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i];
    const next = matches[i + 1];
    const sliceEnd = next ? next.index : rawContent.length;
    const segment = rawContent.slice(current.endIndex, sliceEnd);
    if (!segment) continue;

    plain += segment;
    tokens.push({
      startMs: current.timeMs,
      endMs: next
        ? Math.max(current.timeMs + 80, next.timeMs)
        : current.timeMs + 600,
      text: segment,
    });
  }

  return {
    plainText: plain.trim(),
    words: tokens.length > 0 ? tokens : undefined,
  };
}

/**
 * 解析单轨 LRC 文本：
 * - 支持单行多时间戳（如 `[00:12.00][01:05.00]副歌`）
 * - 支持增强型逐字时间戳（如 `<00:33.00>Look <00:33.60>at`）
 * - 支持 `[offset:±ms]`
 * - 保留空白间奏行（标记 `isInterlude: true`）
 * - 自动过滤 `[ti:]`、`[ar:]` 等元信息头
 */
export function parseLrcTrack(lrc?: string): RawTimedLine[] {
  if (!lrc || !lrc.trim()) {
    return [];
  }

  const rawLines = lrc.replace(/\r\n?/g, '\n').split('\n');
  let offsetMs = 0;

  for (const line of rawLines) {
    const match = line.trim().match(OFFSET_TAG_REGEX);
    if (match) {
      offsetMs = Number(match[1]) || 0;
      break;
    }
  }

  const parsed: RawTimedLine[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    TIMESTAMP_TAG_REGEX.lastIndex = 0;
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;

    while ((match = TIMESTAMP_TAG_REGEX.exec(trimmed)) !== null) {
      const hours = match[1] ? Number(match[1]) : 0;
      const minutes = match[1] ? Number(match[2]) : Number(match[5]);
      const seconds = match[1] ? Number(match[3]) : Number(match[6]);
      const ms = parseFractionToMs(match[1] ? match[4] : match[7]);
      const totalMs = Math.max(
        0,
        hours * 3600_000 + minutes * 60_000 + seconds * 1000 + ms + offsetMs
      );
      timestamps.push(totalMs);
    }

    if (timestamps.length === 0) {
      if (META_TAG_REGEX.test(trimmed)) continue;
      continue;
    }

    const rawContent = trimmed.replace(TIMESTAMP_TAG_REGEX, '');
    const { plainText, words } = parseEnhancedWords(
      rawContent,
      timestamps[0],
      offsetMs
    );
    const isInterlude = plainText.length === 0;

    for (const timeMs of timestamps) {
      parsed.push({
        timeMs,
        text: plainText,
        words: timestamps.length === 1 ? words : undefined,
        isInterlude,
      });
    }
  }

  parsed.sort((a, b) => a.timeMs - b.timeMs);

  // 同时间戳去重合并：若存在有效歌词则丢弃同刻空白间奏行
  const deduped: RawTimedLine[] = [];
  for (const entry of parsed) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.timeMs === entry.timeMs) {
      if (prev.isInterlude && !entry.isInterlude) {
        deduped[deduped.length - 1] = entry;
      } else if (!prev.isInterlude && !entry.isInterlude && prev.text !== entry.text) {
        prev.text = `${prev.text} ${entry.text}`;
        // 合并文本后清除旧逐字时间戳，防止词组与合并后文本错位
        prev.words = undefined;
      }
      continue;
    }
    deduped.push(entry);
  }

  return deduped;
}

/**
 * 双阶段辅助轨对齐算法（借鉴 LGMP parseLrcText 思想）：
 * - Pass 1：时间轴对齐。支持固定容差（如 ±80ms）或基于相邻行距的自适应局部窗口（不超过相邻行距的 52%，避免误抢邻行）；
 * - Pass 2：当主轨来自逐字 YRC 且与传统 LRC 时间轴漂移超出容差时，按归一化文本与参考 LRC 桥接，找回对应的翻译或罗马音。
 */
function alignSecondaryTrack(
  mainLines: LyricLine[],
  secondaryRaw: RawTimedLine[],
  toleranceMs: number,
  field: 'translation' | 'romanization',
  options?: {
    adaptiveTolerance?: boolean;
    referenceLrcRaw?: RawTimedLine[];
  }
): boolean {
  const candidates = secondaryRaw.filter((item) => !item.isInterlude && item.text.length > 0);
  if (candidates.length === 0) return false;

  const used = new Set<number>();
  let matchedAny = false;
  const adaptive = Boolean(options?.adaptiveTolerance);
  let candCursor = 0;

  // Pass 1：单调双指针时间轴对齐（O(N+M)，自适应窗口上限 0.49 倍行距防止误抢邻行）
  for (let idx = 0; idx < mainLines.length; idx += 1) {
    const line = mainLines[idx];
    if (line.isInterlude || !line.text) continue;

    let effectiveTol = toleranceMs;
    if (adaptive) {
      const prevLine = mainLines[idx - 1];
      const nextLine = mainLines[idx + 1];
      const prevHalf = prevLine
        ? Math.max(250, (line.timeMs - prevLine.timeMs) * 0.49)
        : 1650;
      const nextHalf = nextLine
        ? Math.max(250, (nextLine.timeMs - line.timeMs) * 0.49)
        : 1650;
      effectiveTol = Math.min(1650, Math.max(toleranceMs, Math.min(prevHalf, nextHalf)));
    }

    while (candCursor < candidates.length && candidates[candCursor].timeMs < line.timeMs - effectiveTol) {
      candCursor += 1;
    }

    let bestIndex = -1;
    let bestDelta = effectiveTol + 1;

    for (let i = candCursor; i < candidates.length; i += 1) {
      if (used.has(i)) continue;
      const diff = candidates[i].timeMs - line.timeMs;
      if (diff > effectiveTol) break;
      const delta = Math.abs(diff);
      if (delta <= effectiveTol && delta < bestDelta) {
        bestDelta = delta;
        bestIndex = i;
      }
    }

    if (bestIndex !== -1) {
      used.add(bestIndex);
      if (candidates[bestIndex].text !== '//') {
        line[field] = candidates[bestIndex].text;
        matchedAny = true;
      }
    }
  }

  // Pass 2：YRC 与传统 LRC 存在时间漂移时，用归一化文本 Map 桥接（O(N+M)）
  const refLrc = options?.referenceLrcRaw?.filter((r) => !r.isInterlude && r.text.length > 0);
  if (refLrc && refLrc.length > 0) {
    const refIndexMap = new Map<string, number[]>();
    for (let j = 0; j < refLrc.length; j += 1) {
      const norm = normalizeLyricMatchText(refLrc[j].text);
      if (!norm) continue;
      const list = refIndexMap.get(norm);
      if (list) list.push(j);
      else refIndexMap.set(norm, [j]);
    }

    for (const line of mainLines) {
      if (line.isInterlude || !line.text || line[field]) continue;
      const targetNorm = normalizeLyricMatchText(line.text);
      if (!targetNorm) continue;
      const matches = refIndexMap.get(targetNorm);
      if (!matches) continue;

      let matchedRef: RawTimedLine | null = null;
      let minRefDiff = 8001;
      for (const j of matches) {
        const diff = Math.abs(refLrc[j].timeMs - line.timeMs);
        if (diff <= 8000 && diff < minRefDiff) {
          minRefDiff = diff;
          matchedRef = refLrc[j];
        }
      }
      if (!matchedRef) continue;

      // 在 candidates 上二分定位起始扫描点
      let lo = 0;
      let hi = candidates.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (candidates[mid].timeMs < matchedRef.timeMs - 650) lo = mid + 1;
        else hi = mid;
      }

      let bestIdx = -1;
      let bestDiff = 651;
      for (let k = lo; k < candidates.length; k += 1) {
        const diff = candidates[k].timeMs - matchedRef.timeMs;
        if (diff > 650) break;
        if (used.has(k)) continue;
        const absDiff = Math.abs(diff);
        if (absDiff < bestDiff) {
          bestDiff = absDiff;
          bestIdx = k;
        }
      }
      if (bestIdx !== -1) {
        used.add(bestIdx);
        if (candidates[bestIdx].text !== '//') {
          line[field] = candidates[bestIdx].text;
          matchedAny = true;
        }
      }
    }
  }

  return matchedAny;
}

function matchesInstrumentalHint(text: string): boolean {
  return INSTRUMENTAL_PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(text));
}

export interface ParseLyricOptions {
  /** 翻译/罗马音对齐容差，默认 80ms */
  toleranceMs?: number;
  /** 是否开启基于行间距的自适应容差（存在 YRC 时自动开启） */
  adaptiveTolerance?: boolean;
}

/**
 * 多语种与纯音乐歌词引擎主入口（纯函数，完全独立于 UI 层）。
 */
export function parseLyricData(
  data?: LyricData | null,
  options?: ParseLyricOptions
): ParsedLyric {
  const toleranceMs = options?.toleranceMs ?? DEFAULT_ALIGNMENT_TOLERANCE_MS;

  if (!data) {
    return {
      mode: 'instrumental',
      lines: [],
      hasTranslation: false,
      hasRomanization: false,
      instrumentalReason: 'empty',
      placeholderText: '纯音乐，请欣赏',
    };
  }

  const yrcRaw = parseYrcTrack(data.yrc);
  const lrcRaw = parseLrcTrack(data.original);
  const useYrcPrimary = yrcRaw.length > 0;
  const originalRaw = useYrcPrimary ? yrcRaw : lrcRaw;
  const translationRaw = parseLrcTrack(data.translation);
  const romanizationRaw = parseLrcTrack(data.romanization);

  const validOriginalLines = originalRaw.filter(
    (line) => !line.isInterlude && line.text.length > 0
  );

  // 纯音乐智能判定 1：显式标记 isInstrumental === true
  if (data.isInstrumental === true) {
    return {
      mode: 'instrumental',
      lines: [],
      hasTranslation: false,
      hasRomanization: false,
      instrumentalReason: 'flag',
      placeholderText: validOriginalLines[0]?.text || '纯音乐，请欣赏',
    };
  }

  // 纯音乐智能判定 2：解析后有效歌词为空
  if (validOriginalLines.length === 0) {
    return {
      mode: 'instrumental',
      lines: [],
      hasTranslation: false,
      hasRomanization: false,
      instrumentalReason: 'empty',
      placeholderText: '纯音乐，请欣赏',
    };
  }

  // 纯音乐智能判定 3：有效行数 <= 2 且匹配纯音乐提示词
  if (
    validOriginalLines.length <= 2 &&
    validOriginalLines.some((line) => matchesInstrumentalHint(line.text))
  ) {
    const matchedHint = validOriginalLines.find((line) =>
      matchesInstrumentalHint(line.text)
    );
    return {
      mode: 'instrumental',
      lines: [],
      hasTranslation: false,
      hasRomanization: false,
      instrumentalReason: 'placeholder',
      placeholderText: matchedHint?.text || '纯音乐，请欣赏',
    };
  }

  const lines: LyricLine[] = originalRaw.map((item, idx) => {
    const nextItem = originalRaw[idx + 1];
    const lastWordEnd = item.words?.[item.words.length - 1]?.endMs;
    const rawGap = nextItem
      ? Math.max(400, nextItem.timeMs - item.timeMs)
      : DEFAULT_LINE_DURATION_MS;
    const estimatedEnd =
      item.timeMs + Math.min(rawGap, MAX_ESTIMATED_LINE_DURATION_MS);

    return {
      timeMs: item.timeMs,
      endTimeMs:
        item.endTimeMs ??
        (lastWordEnd ? Math.max(lastWordEnd, item.timeMs + 400) : estimatedEnd),
      text: item.text,
      words: item.words,
      isInterlude: item.isInterlude || undefined,
    };
  });

  const alignOpts = {
    adaptiveTolerance: options?.adaptiveTolerance ?? useYrcPrimary,
    referenceLrcRaw: useYrcPrimary ? lrcRaw : undefined,
  };

  const hasTranslation = alignSecondaryTrack(
    lines,
    translationRaw,
    toleranceMs,
    'translation',
    alignOpts
  );
  const hasRomanization = alignSecondaryTrack(
    lines,
    romanizationRaw,
    toleranceMs,
    'romanization',
    alignOpts
  );

  return {
    mode: 'lyrics',
    lines,
    hasTranslation,
    hasRomanization,
  };
}

/**
 * 二分查找当前播放进度对应的歌词行索引；尚未到达第一句返回 -1。
 */
export function findActiveLyricIndex(lines: LyricLine[], positionMs: number): number {
  if (lines.length === 0 || !Number.isFinite(positionMs) || positionMs < lines[0].timeMs) {
    return -1;
  }

  let low = 0;
  let high = lines.length - 1;
  let result = 0;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (lines[mid].timeMs <= positionMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}

/**
 * 计算当前歌词行的逐字扫光进度 [0, 1]：
 * - 若该行带有增强型逐字时间戳（words），按实际词级时间轴精确插值；
 * - 否则按行起止时间（endTimeMs - timeMs）平滑估算演唱进度（留 8% 句尾尾音余量）。
 */
export function computeLineSweepProgress(
  line: LyricLine,
  positionMs: number
): number {
  if (line.isInterlude || !line.text) return 0;
  if (positionMs <= line.timeMs) return 0;

  if (line.words && line.words.length > 0) {
    const totalChars = line.words.reduce((sum, w) => sum + w.text.length, 0);
    if (totalChars === 0) return 0;

    let completedChars = 0;
    for (const word of line.words) {
      if (positionMs >= word.endMs) {
        completedChars += word.text.length;
      } else if (positionMs > word.startMs) {
        const span = Math.max(1, word.endMs - word.startMs);
        completedChars += word.text.length * ((positionMs - word.startMs) / span);
        break;
      } else {
        break;
      }
    }
    return Math.max(0, Math.min(1, completedChars / totalChars));
  }

  const endMs = line.endTimeMs ?? line.timeMs + DEFAULT_LINE_DURATION_MS;
  const effectiveDuration = Math.max(400, (endMs - line.timeMs) * 0.92);
  return Math.max(0, Math.min(1, (positionMs - line.timeMs) / effectiveDuration));
}

/**
 * 结合曲目自身语言能力与用户显示偏好，计算实际应显示的辅助轨开关与渲染态。
 */
export function resolveLyricDisplayState(
  parsed: ParsedLyric,
  preferences: LyricDisplayPreferences
): {
  canToggleTranslation: boolean;
  canToggleRomanization: boolean;
  renderTranslation: boolean;
  renderRomanization: boolean;
} {
  const canToggleTranslation = parsed.mode === 'lyrics' && parsed.hasTranslation;
  const canToggleRomanization = parsed.mode === 'lyrics' && parsed.hasRomanization;

  return {
    canToggleTranslation,
    canToggleRomanization,
    renderTranslation: canToggleTranslation && preferences.showTranslation,
    renderRomanization: canToggleRomanization && preferences.showRomanization,
  };
}
