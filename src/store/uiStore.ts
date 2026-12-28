import { create } from 'zustand';

interface UiStoreState {
  /** 当前处于活跃状态的歌单页实例 ID（防止多实例/切歌单时旧页 cleanup 误清状态） */
  activePlaylistOwnerId: number | null;
  /** 歌单详情页处于 3D 专辑滚动视图时隐藏底部迷你播放条 */
  hideMiniPlayerInPlaylist: boolean;
  syncPlaylistUi: (ownerId: number, hideMiniPlayer: boolean) => void;
  clearPlaylistUi: (ownerId: number) => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  activePlaylistOwnerId: null,
  hideMiniPlayerInPlaylist: false,
  syncPlaylistUi: (ownerId, hideMiniPlayer) =>
    set((state) =>
      state.activePlaylistOwnerId === ownerId &&
      state.hideMiniPlayerInPlaylist === hideMiniPlayer
        ? state
        : {
            activePlaylistOwnerId: ownerId,
            hideMiniPlayerInPlaylist: hideMiniPlayer,
          }
    ),
  clearPlaylistUi: (ownerId) =>
    set((state) =>
      state.activePlaylistOwnerId !== ownerId
        ? state
        : {
            activePlaylistOwnerId: null,
            hideMiniPlayerInPlaylist: false,
          }
    ),
}));
