import { useUiStore } from '@/store/uiStore';

describe('uiStore playlist backdrop ownership', () => {
  beforeEach(() => {
    useUiStore.setState({
      activePlaylistOwnerId: null,
      hideMiniPlayerInPlaylist: false,
      playlistBackdrop: null,
      motionFreezeCount: 0,
    });
  });

  it('syncs backdrop and clears it only for the active owner', () => {
    const firstBackdrop = {
      artworkUri: 'https://example.com/a.jpg',
      tintColor: '#122334',
      auraColor: 'rgba(10, 20, 30, 0.5)',
      secondaryColor: 'rgba(40, 50, 60, 0.4)',
    };
    const secondBackdrop = {
      artworkUri: 'https://example.com/b.jpg',
      tintColor: '#223344',
      auraColor: 'rgba(70, 80, 90, 0.5)',
      secondaryColor: 'rgba(100, 110, 120, 0.4)',
    };

    useUiStore.getState().syncPlaylistUi(1, true);
    useUiStore.getState().syncPlaylistBackdrop(1, firstBackdrop);
    expect(useUiStore.getState().playlistBackdrop).toEqual(firstBackdrop);

    // 切换到新歌单实例 2 后，旧实例 1 的 unmount cleanup 不应误清实例 2 的背景
    useUiStore.getState().syncPlaylistUi(2, false);
    useUiStore.getState().syncPlaylistBackdrop(2, secondBackdrop);
    useUiStore.getState().clearPlaylistUi(1);

    expect(useUiStore.getState().activePlaylistOwnerId).toBe(2);
    expect(useUiStore.getState().playlistBackdrop).toEqual(secondBackdrop);

    // 实例 2 退出时应完整清理背景与沉浸状态
    useUiStore.getState().clearPlaylistUi(2);
    expect(useUiStore.getState().activePlaylistOwnerId).toBeNull();
    expect(useUiStore.getState().hideMiniPlayerInPlaylist).toBe(false);
    expect(useUiStore.getState().playlistBackdrop).toBeNull();
  });

  it('skips redundant state updates when backdrop fields are unchanged', () => {
    const backdrop = {
      artworkUri: 'https://example.com/same.jpg',
      tintColor: '#111111',
      auraColor: 'rgba(1, 2, 3, 0.5)',
      secondaryColor: 'rgba(4, 5, 6, 0.4)',
    };

    useUiStore.getState().syncPlaylistBackdrop(7, backdrop);
    const prevRef = useUiStore.getState().playlistBackdrop;
    useUiStore.getState().syncPlaylistBackdrop(7, { ...backdrop });
    expect(useUiStore.getState().playlistBackdrop).toBe(prevRef);
  });

  it('tracks concurrent motion freezes with ref counting and clamps at zero', () => {
    useUiStore.getState().beginMotionFreeze();
    useUiStore.getState().beginMotionFreeze();
    expect(useUiStore.getState().motionFreezeCount).toBe(2);

    useUiStore.getState().endMotionFreeze();
    expect(useUiStore.getState().motionFreezeCount).toBe(1);

    useUiStore.getState().endMotionFreeze();
    useUiStore.getState().endMotionFreeze();
    expect(useUiStore.getState().motionFreezeCount).toBe(0);
  });
});
