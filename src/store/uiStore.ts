import { create } from 'zustand';

export interface PlaylistBackdropState {
  artworkUri?: string;
  tintColor: string;
  auraColor: string;
  secondaryColor: string;
}

interface UiStoreState {
  /** 当前处于活跃状态的歌单页实例 ID（防止多实例/切歌单时旧页 cleanup 误清状态） */
  activePlaylistOwnerId: number | null;
  /** 歌单详情页处于 3D 专辑滚动视图时隐藏底部迷你播放条 */
  hideMiniPlayerInPlaylist: boolean;
  /** 歌单沉浸页的动态氛围背景（提升至 ResponsiveShell 全屏底层渲染，消除平板左侧导轨色彩断层） */
  playlistBackdrop: PlaylistBackdropState | null;
  /** 正在执行高帧率手势/弹簧滑动的组件引用计数（>0 时暂停底层流体背景漂移，停稳后自动恢复） */
  motionFreezeCount: number;
  syncPlaylistUi: (ownerId: number, hideMiniPlayer: boolean) => void;
  syncPlaylistBackdrop: (ownerId: number, backdrop: PlaylistBackdropState) => void;
  clearPlaylistUi: (ownerId: number) => void;
  beginMotionFreeze: () => void;
  endMotionFreeze: () => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  activePlaylistOwnerId: null,
  hideMiniPlayerInPlaylist: false,
  playlistBackdrop: null,
  motionFreezeCount: 0,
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
  syncPlaylistBackdrop: (ownerId, backdrop) =>
    set((state) => {
      const prev = state.playlistBackdrop;
      if (
        state.activePlaylistOwnerId === ownerId &&
        prev !== null &&
        prev.artworkUri === backdrop.artworkUri &&
        prev.tintColor === backdrop.tintColor &&
        prev.auraColor === backdrop.auraColor &&
        prev.secondaryColor === backdrop.secondaryColor
      ) {
        return state;
      }
      return {
        activePlaylistOwnerId: ownerId,
        playlistBackdrop: backdrop,
      };
    }),
  clearPlaylistUi: (ownerId) =>
    set((state) =>
      state.activePlaylistOwnerId !== ownerId
        ? state
        : {
            activePlaylistOwnerId: null,
            hideMiniPlayerInPlaylist: false,
            playlistBackdrop: null,
          }
    ),
  beginMotionFreeze: () =>
    set((state) => ({ motionFreezeCount: state.motionFreezeCount + 1 })),
  endMotionFreeze: () =>
    set((state) => ({
      motionFreezeCount: Math.max(0, state.motionFreezeCount - 1),
    })),
}));
