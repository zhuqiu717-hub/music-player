import {
  classifyLocalFile,
  mergeLyricTrack,
  parseAudioMetadataFromFilename,
  parseLyricFilename,
} from '../localFileParser';

describe('localFileParser', () => {
  it('应准确识别本地音频、歌词与封面图片文件类型', () => {
    expect(classifyLocalFile('Yellow.mp3')).toBe('audio');
    expect(classifyLocalFile('晴天.FLAC')).toBe('audio');
    expect(classifyLocalFile('Yellow.lrc')).toBe('lyric');
    expect(classifyLocalFile('Yellow.trans.lrc')).toBe('lyric');
    expect(classifyLocalFile('cover.jpg')).toBe('image');
    expect(classifyLocalFile('readme.pdf')).toBe('unknown');
  });

  it('应智能拆分带序号与分隔符的音频文件名并对齐同名歌词', () => {
    const meta = parseAudioMetadataFromFilename('02. Coldplay - Yellow.mp3');
    expect(meta.artist).toBe('Coldplay');
    expect(meta.title).toBe('Yellow');

    const origLrc = parseLyricFilename('Coldplay - Yellow.lrc');
    const transLrc = parseLyricFilename('Coldplay - Yellow.trans.lrc');
    const romaLrc = parseLyricFilename('Coldplay - Yellow.roma.lrc');

    expect(origLrc.role).toBe('original');
    expect(origLrc.baseKey).toBe(meta.baseKey);
    expect(transLrc.role).toBe('translation');
    expect(transLrc.baseKey).toBe(meta.baseKey);
    expect(romaLrc.role).toBe('romanization');
    expect(romaLrc.baseKey).toBe(meta.baseKey);
  });

  it('mergeLyricTrack 应正确合并多语种本地歌词轨并取消纯音乐标记', () => {
    const first = mergeLyricTrack(
      { isInstrumental: true },
      'original',
      '[00:01.00]Look at the stars'
    );
    expect(first.isInstrumental).toBe(false);
    expect(first.original).toBe('[00:01.00]Look at the stars');

    const second = mergeLyricTrack(
      first,
      'translation',
      '[00:01.00]仰望漫天星辰'
    );
    expect(second.original).toBe('[00:01.00]Look at the stars');
    expect(second.translation).toBe('[00:01.00]仰望漫天星辰');
  });
});
