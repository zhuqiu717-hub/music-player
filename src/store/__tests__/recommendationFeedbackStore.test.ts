import {
  buildFeedbackTrackKey,
  useRecommendationFeedbackStore,
} from '../recommendationFeedbackStore';
import type { MusicItem } from '@/types/plugin';

const makeTrack = (
  id: string,
  title: string,
  artist: string,
  album = '默认专辑',
  extra?: Record<string, any>
): MusicItem => ({
  id,
  pluginId: 'qq-music-direct',
  title,
  artist,
  album,
  extra,
});

describe('recommendationFeedbackStore', () => {
  beforeEach(() => {
    useRecommendationFeedbackStore.getState().clearAll();
  });

  it('标记不喜欢后应永久过滤该曲目并降低同歌手曲目排序', () => {
    const t1 = makeTrack('1', '不想听的歌', '歌手A', '专辑A');
    const t2 = makeTrack('2', '同歌手其他歌', '歌手A', '专辑B');
    const t3 = makeTrack('3', '全新喜欢的风格', '歌手B', '专辑C');

    useRecommendationFeedbackStore.getState().recordDislike(t1);
    const ranked = useRecommendationFeedbackStore
      .getState()
      .filterAndRankTracks([t1, t2, t3]);

    expect(ranked.map((t) => t.id)).toEqual(['3', '2']);
  });

  it('连续两次标记同一歌手不喜欢时应直接过滤该歌手候选曲目', () => {
    const t1 = makeTrack('1', '歌1', '歌手A');
    const t2 = makeTrack('2', '歌2', '歌手A');
    const t3 = makeTrack('3', '歌3', '歌手A');
    const t4 = makeTrack('4', '歌4', '歌手B');

    const store = useRecommendationFeedbackStore.getState();
    store.recordDislike(t1);
    store.recordDislike(t2);

    const ranked = useRecommendationFeedbackStore
      .getState()
      .filterAndRankTracks([t3, t4]);
    expect(ranked.map((t) => t.id)).toEqual(['4']);
  });

  it('记录正反馈种子应抵消歌手惩罚并前置种子记录', () => {
    const t1 = makeTrack('1', '快切歌', '周杰伦');
    const t2 = makeTrack('2', '红心歌', '周杰伦');

    const store = useRecommendationFeedbackStore.getState();
    store.recordQuickSkip(t1);
    expect(
      useRecommendationFeedbackStore.getState().artistPenaltyMap['周杰伦']
    ).toBeGreaterThan(0);

    store.recordPositiveSeed(t2);
    expect(
      useRecommendationFeedbackStore.getState().artistPenaltyMap['周杰伦']
    ).toBeUndefined();
    expect(
      useRecommendationFeedbackStore.getState().positiveSeeds[0].id
    ).toBe('2');
    expect(buildFeedbackTrackKey(t2)).toBe('qq-music-direct::2');
  });
});
