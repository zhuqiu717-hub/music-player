import {
  computeLineSweepProgress,
  DEFAULT_ALIGNMENT_TOLERANCE_MS,
  findActiveLyricIndex,
  parseLrcTrack,
  parseLyricData,
  resolveLyricDisplayState,
} from '../lyricEngine';

describe('LyricEngine', () => {
  describe('三轨解析与 ±80ms 容差对齐', () => {
    it('应正确解析仅含原文的中文 LRC，包括单行多时间戳与空白间奏行', () => {
      const parsed = parseLyricData({
        original: `[ti:晴窗晚风]
[ar:林叙]
[00:01.00]第一句中文歌词
[00:12.00][01:05.00]副歌重复句
[00:30.50]
[00:40.00]间奏后的歌词`,
      });

      expect(parsed.mode).toBe('lyrics');
      expect(parsed.hasTranslation).toBe(false);
      expect(parsed.hasRomanization).toBe(false);
      expect(parsed.lines).toHaveLength(5);

      expect(parsed.lines[0]).toMatchObject({ timeMs: 1000, text: '第一句中文歌词' });
      expect(parsed.lines[1]).toMatchObject({ timeMs: 12000, text: '副歌重复句' });
      expect(parsed.lines[2]).toMatchObject({
        timeMs: 30500,
        text: '',
        isInterlude: true,
      });
      expect(parsed.lines[3]).toMatchObject({ timeMs: 40000, text: '间奏后的歌词' });
      expect(parsed.lines[4]).toMatchObject({ timeMs: 65000, text: '副歌重复句' });
    });

    it('应对英文原文 + 中文翻译在 ±80ms 容差内精准对齐，超出容差不错误合并', () => {
      const parsed = parseLyricData({
        original: `[00:10.000]First line
[00:20.000]Second line
[00:30.000]Third line`,
        translation: `[00:10.080]第一句（边界 +80ms 命中）
[00:19.920]第二句（边界 -80ms 命中）
[00:30.120]第三句（+120ms 超出容差不合并）`,
      });

      expect(parsed.mode).toBe('lyrics');
      expect(parsed.hasTranslation).toBe(true);
      expect(parsed.hasRomanization).toBe(false);
      expect(parsed.lines[0].translation).toBe('第一句（边界 +80ms 命中）');
      expect(parsed.lines[1].translation).toBe('第二句（边界 -80ms 命中）');
      expect(parsed.lines[2].translation).toBeUndefined();
    });

    it('应正确合并日语三轨歌词（原文 + 翻译 + 罗马音）并探测语言能力', () => {
      const parsed = parseLyricData(
        {
          original: `[00:05.00]星が降る静かな夜に
[00:10.50]君と歩いた坂道の途中`,
          translation: `[00:05.05]在繁星降落的静谧夜晚
[00:10.45]与你并肩走过的坡道中途`,
          romanization: `[00:04.96]Hoshi ga furu shizuka na yoru ni
[00:10.55]Kimi to aruita sakamichi no tochuu`,
        },
        { toleranceMs: DEFAULT_ALIGNMENT_TOLERANCE_MS }
      );

      expect(parsed.mode).toBe('lyrics');
      expect(parsed.hasTranslation).toBe(true);
      expect(parsed.hasRomanization).toBe(true);
      expect(parsed.lines[0]).toMatchObject({
        timeMs: 5000,
        text: '星が降る静かな夜に',
        translation: '在繁星降落的静谧夜晚',
        romanization: 'Hoshi ga furu shizuka na yoru ni',
      });
      expect(parsed.lines[1]).toMatchObject({
        timeMs: 10500,
        text: '君と歩いた坂道の途中',
        translation: '与你并肩走过的坡道中途',
        romanization: 'Kimi to aruita sakamichi no tochuu',
      });
    });

    it('应支持全局 [offset:±ms] 标签与冒号毫秒格式 [mm:ss:xx]', () => {
      const lines = parseLrcTrack(`[offset:+500]
[00:01:25]测试偏移与冒号格式`);

      expect(lines).toHaveLength(1);
      expect(lines[0].timeMs).toBe(1750);
      expect(lines[0].text).toBe('测试偏移与冒号格式');
    });

    it('应支持增强型逐字时间戳 <mm:ss.xx> 与单行柔光扫过进度计算', () => {
      const parsed = parseLyricData({
        original: `[00:10.00]<00:10.00>Look <00:11.00>at <00:12.00>stars
[00:15.00]Plain line without word tags
[00:20.00]Third line`,
      });

      expect(parsed.lines[0].text).toBe('Look at stars');
      expect(parsed.lines[0].words).toHaveLength(3);
      expect(computeLineSweepProgress(parsed.lines[0], 10000)).toBe(0);
      expect(computeLineSweepProgress(parsed.lines[0], 11000)).toBeGreaterThan(0.3);
      expect(computeLineSweepProgress(parsed.lines[0], 11000)).toBeLessThan(0.5);

      // 普通 LRC 行应按估算时长平滑推进
      expect(computeLineSweepProgress(parsed.lines[1], 15000)).toBe(0);
      expect(computeLineSweepProgress(parsed.lines[1], 17300)).toBeCloseTo(0.5, 1);
      expect(computeLineSweepProgress(parsed.lines[1], 20000)).toBe(1);
    });
  });

  describe('纯音乐智能判定', () => {
    it('当 LyricData.isInstrumental === true 时判定为纯音乐', () => {
      const parsed = parseLyricData({
        original: '[00:00.00]纯音乐，请欣赏',
        isInstrumental: true,
      });

      expect(parsed.mode).toBe('instrumental');
      expect(parsed.instrumentalReason).toBe('flag');
      expect(parsed.placeholderText).toBe('纯音乐，请欣赏');
      expect(parsed.hasTranslation).toBe(false);
      expect(parsed.hasRomanization).toBe(false);
    });

    it('当歌词为空或仅有空白间奏行时判定为纯音乐', () => {
      const emptyParsed = parseLyricData({});
      expect(emptyParsed.mode).toBe('instrumental');
      expect(emptyParsed.instrumentalReason).toBe('empty');

      const blankOnlyParsed = parseLyricData({
        original: `[00:00.00]\n[00:15.00]   `,
      });
      expect(blankOnlyParsed.mode).toBe('instrumental');
      expect(blankOnlyParsed.instrumentalReason).toBe('empty');
    });

    it('当有效行数 <= 2 且匹配常见纯音乐提示词时判定为纯音乐', () => {
      const zhHint = parseLyricData({
        original: `[00:00.00]纯音乐，请欣赏`,
      });
      expect(zhHint.mode).toBe('instrumental');
      expect(zhHint.instrumentalReason).toBe('placeholder');

      const enHint = parseLyricData({
        original: `[00:00.00]Title - Artist\n[00:02.00]Instrumental`,
      });
      expect(enHint.mode).toBe('instrumental');
      expect(enHint.instrumentalReason).toBe('placeholder');

      const qqHint = parseLyricData({
        original: `[00:00.00]此歌曲为没有填词的纯音乐，请您欣赏`,
      });
      expect(qqHint.mode).toBe('instrumental');
      expect(qqHint.instrumentalReason).toBe('placeholder');
    });

    it('当正常歌词行数 > 2 即使歌词中包含“纯音乐”字样也不误判为纯音乐', () => {
      const parsed = parseLyricData({
        original: `[00:01.00]耳机里放着一段纯音乐
[00:05.00]窗外下起细雨
[00:10.00]思绪慢慢飘远`,
      });

      expect(parsed.mode).toBe('lyrics');
      expect(parsed.lines).toHaveLength(3);
    });
  });

  describe('进度检索与显示开关解析', () => {
    it('findActiveLyricIndex 应准确返回当前播放行索引', () => {
      const parsed = parseLyricData({
        original: `[00:05.00]Line 1
[00:12.00]Line 2
[00:20.00]Line 3`,
      });

      expect(findActiveLyricIndex(parsed.lines, 2000)).toBe(-1);
      expect(findActiveLyricIndex(parsed.lines, 5000)).toBe(0);
      expect(findActiveLyricIndex(parsed.lines, 11999)).toBe(0);
      expect(findActiveLyricIndex(parsed.lines, 12000)).toBe(1);
      expect(findActiveLyricIndex(parsed.lines, 99999)).toBe(2);
    });

    it('resolveLyricDisplayState 应根据曲目能力与用户偏好决定显示态', () => {
      const jpParsed = parseLyricData({
        original: '[00:01.00]A\n[00:02.00]B\n[00:03.00]C',
        translation: '[00:01.00]甲',
        romanization: '[00:01.00]a',
      });

      expect(
        resolveLyricDisplayState(jpParsed, {
          showTranslation: true,
          showRomanization: false,
        })
      ).toEqual({
        canToggleTranslation: true,
        canToggleRomanization: true,
        renderTranslation: true,
        renderRomanization: false,
      });

      const cnParsed = parseLyricData({
        original: '[00:01.00]一\n[00:02.00]二\n[00:03.00]三',
      });

      expect(
        resolveLyricDisplayState(cnParsed, {
          showTranslation: true,
          showRomanization: true,
        })
      ).toEqual({
        canToggleTranslation: false,
        canToggleRomanization: false,
        renderTranslation: false,
        renderRomanization: false,
      });
    });

    it('支持逐字 YRC 解析与双阶段对齐（自适应窗口 + 文本桥接修复时间轴漂移）', () => {
      const parsed = parseLyricData({
        // YRC 时间轴整体比传统 LRC 偏移 2.4 秒，超出 1.65s 窗口，需要 Pass 2 通过 LRC 文本桥接找回译文与罗马音
        yrc: `[12400,3200](12400,800,0)星(13200,800,0)降る(14000,1600,0)夜に
[18400,2800](18400,1200,0)君と(19600,1600,0)約束`,
        original: `[00:10.00]星降る夜に
[00:16.00]君と約束`,
        translation: `[00:10.10]在繁星坠落的夜晚
[00:16.05]与你许下约定`,
        romanization: `[00:10.02]Hoshi furu yoru ni
[00:16.08]Kimi to yakusoku`,
      });

      expect(parsed.mode).toBe('lyrics');
      expect(parsed.lines).toHaveLength(2);
      expect(parsed.lines[0].words).toHaveLength(3);
      expect(parsed.lines[0].words?.[0]).toEqual({
        startMs: 12400,
        endMs: 13200,
        text: '星',
      });
      expect(parsed.hasTranslation).toBe(true);
      expect(parsed.hasRomanization).toBe(true);
      expect(parsed.lines[0].translation).toBe('在繁星坠落的夜晚');
      expect(parsed.lines[0].romanization).toBe('Hoshi furu yoru ni');
      expect(parsed.lines[1].translation).toBe('与你许下约定');
      expect(parsed.lines[1].romanization).toBe('Kimi to yakusoku');
    });
  });
});
