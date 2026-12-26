import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { MusicItem } from '@/types/plugin';

/** 首页焦点画廊选中项：'favorite' 表示「喜欢」，其余为自定义分组 id */
export type HeroSelectionId = 'favorite' | string;

export const FAVORITE_HERO_SELECTION = 'favorite' as const;
export const CUSTOM_HERO_PLUGIN_ID = 'custom-hero';

const STORAGE_KEY = '@tablet_music/custom_hero_v2';
const LEGACY_STORAGE_KEY_V1 = '@tablet_music/custom_hero_v1';
const LEGACY_MOCK_PLUGIN_ID = 'builtin-mock';
const MAX_PERSISTED_DATA_URI_LENGTH = 64 * 1024;
const MAX_CUSTOM_ENTRIES_PER_SHELF = 300;
const MAX_CUSTOM_SHELVES = 12;

export interface CustomHeroEntry {
  entryId: string;
  kind: 'track' | 'album';
  title: string;
  subtitle: string;
  coverUrl?: string;
  primaryTrack: MusicItem;
  tracks: MusicItem[];
  addedAt: number;
}

export interface CustomHeroShelf {
  id: string;
  name: string;
  entries: CustomHeroEntry[];
  createdAt: number;
}

export interface AlbumCandidate {
  entryId: string;
  pluginId: string;
  albumName: string;
  artist: string;
  coverUrl?: string;
  tracks: MusicItem[];
}

interface PersistedCustomHeroStateV2 {
  activeSelection: HeroSelectionId;
  shelves: CustomHeroShelf[];
}

interface CustomHeroStoreState {
  activeSelection: HeroSelectionId;
  shelves: CustomHeroShelf[];
  hydrated: boolean;

  hydrate: () => Promise<void>;
  setActiveSelection: (selection: HeroSelectionId) => Promise<void>;
  createShelf: (name?: string) => Promise<CustomHeroShelf | null>;
  renameShelf: (shelfId: string, name: string) => Promise<void>;
  deleteShelf: (shelfId: string) => Promise<void>;
  addTrack: (shelfId: string, track: MusicItem) => Promise<boolean>;
  addTracksBatch: (shelfId: string, tracks: MusicItem[]) => Promise<number>;
  addAlbum: (
    shelfId: string,
    input: {
      pluginId: string;
      albumName: string;
      artist: string;
      coverUrl?: string;
      tracks: MusicItem[];
    }
  ) => Promise<boolean>;
  addAlbumsBatch: (shelfId: string, albums: AlbumCandidate[]) => Promise<number>;
  removeEntry: (shelfId: string, entryId: string) => Promise<void>;
  removeEntriesBatch: (shelfId: string, entryIds: string[]) => Promise<void>;
  moveEntry: (
    shelfId: string,
    entryId: string,
    direction: 'up' | 'down' | 'top'
  ) => Promise<void>;
  clearEntries: (shelfId: string) => Promise<void>;
}

export function createDefaultShelves(
  initialFirstEntries: CustomHeroEntry[] = []
): CustomHeroShelf[] {
  const base = Date.now();
  return [
    {
      id: 'custom-1',
      name: '自定义 1',
      entries: initialFirstEntries,
      createdAt: base,
    },
    {
      id: 'custom-2',
      name: '自定义 2',
      entries: [],
      createdAt: base + 1,
    },
    {
      id: 'custom-3',
      name: '自定义 3',
      entries: [],
      createdAt: base + 2,
    },
  ];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeCover(coverUrl?: string): string | undefined {
  if (!coverUrl) return undefined;
  if (
    coverUrl.startsWith('data:') &&
    coverUrl.length > MAX_PERSISTED_DATA_URI_LENGTH
  ) {
    return undefined;
  }
  return coverUrl;
}

function sanitizeTrack(track: MusicItem): MusicItem {
  const safeCover = sanitizeCover(track.coverUrl);
  if (safeCover === track.coverUrl) return track;
  return { ...track, coverUrl: safeCover };
}

function isValidTrack(value: unknown): value is MusicItem {
  return (
    isPlainObject(value) &&
    typeof value.id === 'string' &&
    typeof value.pluginId === 'string' &&
    value.pluginId !== LEGACY_MOCK_PLUGIN_ID &&
    typeof value.title === 'string'
  );
}

function parseEntryList(rawList: unknown): {
  entries: CustomHeroEntry[];
  dirty: boolean;
} {
  const entries: CustomHeroEntry[] = [];
  let dirty = false;
  if (!Array.isArray(rawList)) {
    return { entries, dirty: false };
  }
  for (const item of rawList) {
    if (
      !isPlainObject(item) ||
      typeof item.entryId !== 'string' ||
      (item.kind !== 'track' && item.kind !== 'album') ||
      typeof item.title !== 'string' ||
      !isValidTrack(item.primaryTrack)
    ) {
      dirty = true;
      continue;
    }
    const validTracks = Array.isArray(item.tracks)
      ? item.tracks.filter(isValidTrack)
      : [item.primaryTrack];
    if (validTracks.length === 0) {
      dirty = true;
      continue;
    }
    entries.push({
      entryId: item.entryId,
      kind: item.kind,
      title: item.title,
      subtitle:
        typeof item.subtitle === 'string'
          ? item.subtitle
          : item.primaryTrack.artist,
      coverUrl:
        typeof item.coverUrl === 'string'
          ? item.coverUrl
          : item.primaryTrack.coverUrl,
      primaryTrack: item.primaryTrack,
      tracks: validTracks,
      addedAt:
        typeof item.addedAt === 'number' && Number.isFinite(item.addedAt)
          ? item.addedAt
          : Date.now(),
    });
  }
  return { entries, dirty };
}

export function buildCustomTrackEntryId(track: MusicItem): string {
  return `track::${track.pluginId}::${track.id}`;
}

export function buildCustomAlbumEntryId(
  pluginId: string,
  albumName: string,
  artist: string
): string {
  const normAlbum = albumName.trim().toLowerCase();
  const normArtist = artist.trim().toLowerCase();
  return `album::${pluginId}::${normAlbum}::${normArtist}`;
}

export function groupTracksIntoAlbums(tracks: MusicItem[]): AlbumCandidate[] {
  const byKey = new Map<string, AlbumCandidate>();
  const ordered: AlbumCandidate[] = [];

  for (const track of tracks) {
    if (!track || track.pluginId === LEGACY_MOCK_PLUGIN_ID) continue;
    const rawAlbum = track.album?.trim();
    const albumName =
      rawAlbum && rawAlbum !== '本地曲库'
        ? rawAlbum
        : track.title.trim() || '未命名专辑';
    const artist = track.artist?.trim() || '未知歌手';
    const entryId = buildCustomAlbumEntryId(track.pluginId, albumName, artist);

    const existing = byKey.get(entryId);
    if (existing) {
      if (
        !existing.tracks.some(
          (t) => t.id === track.id && t.pluginId === track.pluginId
        )
      ) {
        existing.tracks.push(track);
      }
      if (!existing.coverUrl && track.coverUrl) {
        existing.coverUrl = track.coverUrl;
      }
    } else {
      const candidate: AlbumCandidate = {
        entryId,
        pluginId: track.pluginId,
        albumName,
        artist,
        coverUrl: track.coverUrl,
        tracks: [track],
      };
      byKey.set(entryId, candidate);
      ordered.push(candidate);
    }
  }

  return ordered;
}

export function flattenCustomHeroTracks(entries: CustomHeroEntry[]): MusicItem[] {
  const seen = new Set<string>();
  const flat: MusicItem[] = [];

  for (const entry of entries) {
    const sourceTracks =
      entry.tracks.length > 0 ? entry.tracks : [entry.primaryTrack];
    for (const track of sourceTracks) {
      const key = `${track.pluginId}::${track.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      flat.push(track);
    }
  }
  return flat;
}

let hydratePromise: Promise<void> | null = null;
let writeChain: Promise<void> = Promise.resolve();

function persistState(snapshot: PersistedCustomHeroStateV2): Promise<void> {
  const sanitized: PersistedCustomHeroStateV2 = {
    activeSelection: snapshot.activeSelection,
    shelves: snapshot.shelves.slice(0, MAX_CUSTOM_SHELVES).map((shelf) => ({
      ...shelf,
      entries: shelf.entries
        .slice(0, MAX_CUSTOM_ENTRIES_PER_SHELF)
        .map((entry) => ({
          ...entry,
          coverUrl: sanitizeCover(entry.coverUrl),
          primaryTrack: sanitizeTrack(entry.primaryTrack),
          tracks: entry.tracks.map(sanitizeTrack),
        })),
    })),
  };

  writeChain = writeChain
    .then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized)))
    .catch(() => {
      // 忽略存储写入异常，不阻塞交互
    });

  return writeChain;
}

function nextDefaultShelfName(existing: CustomHeroShelf[]): string {
  const used = new Set(existing.map((s) => s.name.trim()));
  for (let n = 1; n <= 99; n += 1) {
    const candidate = `自定义 ${n}`;
    if (!used.has(candidate)) return candidate;
  }
  return `自定义 ${existing.length + 1}`;
}

export const useCustomHeroStore = create<CustomHeroStoreState>((set, get) => ({
  activeSelection: FAVORITE_HERO_SELECTION,
  shelves: createDefaultShelves(),
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    if (hydratePromise) return hydratePromise;

    hydratePromise = (async () => {
      try {
        const rawV2 = await AsyncStorage.getItem(STORAGE_KEY);
        if (rawV2) {
          const parsed = JSON.parse(rawV2) as unknown;
          if (isPlainObject(parsed) && Array.isArray(parsed.shelves)) {
            let dirty = false;
            const shelves: CustomHeroShelf[] = [];
            for (const rawShelf of parsed.shelves) {
              if (
                !isPlainObject(rawShelf) ||
                typeof rawShelf.id !== 'string' ||
                !rawShelf.id.trim() ||
                typeof rawShelf.name !== 'string' ||
                !rawShelf.name.trim()
              ) {
                dirty = true;
                continue;
              }
              const parsedEntries = parseEntryList(rawShelf.entries);
              if (parsedEntries.dirty) dirty = true;
              shelves.push({
                id: rawShelf.id,
                name: rawShelf.name.trim(),
                entries: parsedEntries.entries,
                createdAt:
                  typeof rawShelf.createdAt === 'number' &&
                  Number.isFinite(rawShelf.createdAt)
                    ? rawShelf.createdAt
                    : Date.now(),
              });
            }

            const finalShelves =
              shelves.length > 0 ? shelves : createDefaultShelves();
            const rawSel =
              typeof parsed.activeSelection === 'string'
                ? parsed.activeSelection
                : FAVORITE_HERO_SELECTION;
            const validSelection: HeroSelectionId =
              rawSel === FAVORITE_HERO_SELECTION ||
              finalShelves.some((s) => s.id === rawSel)
                ? rawSel
                : FAVORITE_HERO_SELECTION;

            if (validSelection !== rawSel || shelves.length === 0) {
              dirty = true;
            }

            set({
              activeSelection: validSelection,
              shelves: finalShelves,
              hydrated: true,
            });
            if (dirty) {
              void persistState({
                activeSelection: validSelection,
                shelves: finalShelves,
              });
            }
            return;
          }
        }

        // 兼容迁移旧版 v1 单列表数据到「自定义 1」
        const rawV1 = await AsyncStorage.getItem(LEGACY_STORAGE_KEY_V1);
        if (rawV1) {
          const parsedV1 = JSON.parse(rawV1) as unknown;
          if (isPlainObject(parsedV1)) {
            const { entries: migratedEntries } = parseEntryList(parsedV1.entries);
            const shelves = createDefaultShelves(migratedEntries);
            const activeSelection: HeroSelectionId =
              parsedV1.mode === 'custom'
                ? shelves[0].id
                : FAVORITE_HERO_SELECTION;
            set({ activeSelection, shelves, hydrated: true });
            void persistState({ activeSelection, shelves });
            return;
          }
        }

        set({ hydrated: true });
      } catch {
        set({ hydrated: true });
      }
    })().finally(() => {
      hydratePromise = null;
    });

    return hydratePromise;
  },

  setActiveSelection: async (selection) => {
    const { shelves, activeSelection } = get();
    const isValid =
      selection === FAVORITE_HERO_SELECTION ||
      shelves.some((s) => s.id === selection);
    if (!isValid || activeSelection === selection) return;
    set({ activeSelection: selection });
    await persistState({ activeSelection: selection, shelves });
  },

  createShelf: async (name) => {
    const current = get().shelves;
    if (current.length >= MAX_CUSTOM_SHELVES) return null;
    const cleanName = name?.trim() || nextDefaultShelfName(current);
    const shelf: CustomHeroShelf = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName.slice(0, 16),
      entries: [],
      createdAt: Date.now(),
    };
    const nextShelves = [...current, shelf];
    set({ shelves: nextShelves, activeSelection: shelf.id });
    await persistState({ activeSelection: shelf.id, shelves: nextShelves });
    return shelf;
  },

  renameShelf: async (shelfId, name) => {
    const trimmed = name.trim().slice(0, 16);
    if (!trimmed) return;
    const current = get().shelves;
    const idx = current.findIndex((s) => s.id === shelfId);
    if (idx < 0 || current[idx].name === trimmed) return;
    const nextShelves = [...current];
    nextShelves[idx] = { ...current[idx], name: trimmed };
    set({ shelves: nextShelves });
    await persistState({
      activeSelection: get().activeSelection,
      shelves: nextShelves,
    });
  },

  deleteShelf: async (shelfId) => {
    const current = get().shelves;
    // 至少保留 1 个自定义分组，保证用户始终可编辑自定义歌曲
    if (current.length <= 1) return;
    const idx = current.findIndex((s) => s.id === shelfId);
    if (idx < 0) return;

    const nextShelves = current.filter((s) => s.id !== shelfId);
    const nextSelection: HeroSelectionId =
      get().activeSelection === shelfId
        ? nextShelves[Math.max(0, idx - 1)]?.id ?? FAVORITE_HERO_SELECTION
        : get().activeSelection;

    set({ shelves: nextShelves, activeSelection: nextSelection });
    await persistState({ activeSelection: nextSelection, shelves: nextShelves });
  },

  addTrack: async (shelfId, track) => {
    if (track.pluginId === LEGACY_MOCK_PLUGIN_ID) return false;
    const current = get().shelves;
    const shelfIdx = current.findIndex((s) => s.id === shelfId);
    if (shelfIdx < 0) return false;

    const shelf = current[shelfIdx];
    const entryId = buildCustomTrackEntryId(track);
    if (shelf.entries.some((item) => item.entryId === entryId)) {
      return false;
    }

    const nextEntry: CustomHeroEntry = {
      entryId,
      kind: 'track',
      title: track.title,
      subtitle: track.artist,
      coverUrl: track.coverUrl,
      primaryTrack: track,
      tracks: [track],
      addedAt: Date.now(),
    };

    const nextShelves = [...current];
    nextShelves[shelfIdx] = {
      ...shelf,
      entries: [nextEntry, ...shelf.entries].slice(
        0,
        MAX_CUSTOM_ENTRIES_PER_SHELF
      ),
    };
    set({ shelves: nextShelves });
    await persistState({
      activeSelection: get().activeSelection,
      shelves: nextShelves,
    });
    return true;
  },

  addTracksBatch: async (shelfId, tracks) => {
    const current = get().shelves;
    const shelfIdx = current.findIndex((s) => s.id === shelfId);
    if (shelfIdx < 0) return 0;

    const shelf = current[shelfIdx];
    const existingIds = new Set(shelf.entries.map((item) => item.entryId));
    const additions: CustomHeroEntry[] = [];
    const now = Date.now();

    for (let i = 0; i < tracks.length; i += 1) {
      const track = tracks[i];
      if (!track || track.pluginId === LEGACY_MOCK_PLUGIN_ID) continue;
      const entryId = buildCustomTrackEntryId(track);
      if (existingIds.has(entryId)) continue;
      existingIds.add(entryId);
      additions.push({
        entryId,
        kind: 'track',
        title: track.title,
        subtitle: track.artist,
        coverUrl: track.coverUrl,
        primaryTrack: track,
        tracks: [track],
        addedAt: now + i,
      });
    }

    if (additions.length === 0) return 0;

    const nextShelves = [...current];
    nextShelves[shelfIdx] = {
      ...shelf,
      entries: [...shelf.entries, ...additions].slice(
        0,
        MAX_CUSTOM_ENTRIES_PER_SHELF
      ),
    };
    set({ shelves: nextShelves });
    await persistState({
      activeSelection: get().activeSelection,
      shelves: nextShelves,
    });
    return additions.length;
  },

  addAlbum: async (shelfId, { pluginId, albumName, artist, coverUrl, tracks }) => {
    const cleanTracks = tracks.filter(
      (t) => t.pluginId !== LEGACY_MOCK_PLUGIN_ID
    );
    if (cleanTracks.length === 0) return false;

    const current = get().shelves;
    const shelfIdx = current.findIndex((s) => s.id === shelfId);
    if (shelfIdx < 0) return false;

    const shelf = current[shelfIdx];
    const safeAlbumName =
      albumName.trim() || cleanTracks[0].album?.trim() || cleanTracks[0].title;
    const safeArtist = artist.trim() || cleanTracks[0].artist || '未知歌手';
    const entryId = buildCustomAlbumEntryId(pluginId, safeAlbumName, safeArtist);
    const existingIdx = shelf.entries.findIndex((item) => item.entryId === entryId);

    const nextShelves = [...current];

    if (existingIdx >= 0) {
      const existing = shelf.entries[existingIdx];
      const mergedTracks = [...existing.tracks];
      let addedNew = false;
      for (const track of cleanTracks) {
        if (
          !mergedTracks.some(
            (t) => t.id === track.id && t.pluginId === track.pluginId
          )
        ) {
          mergedTracks.push(track);
          addedNew = true;
        }
      }
      if (!addedNew) return false;

      const updated: CustomHeroEntry = {
        ...existing,
        coverUrl: existing.coverUrl || coverUrl || mergedTracks[0]?.coverUrl,
        tracks: mergedTracks,
        subtitle: `${safeArtist} · ${mergedTracks.length} 首`,
      };
      const nextEntries = [...shelf.entries];
      nextEntries[existingIdx] = updated;
      nextShelves[shelfIdx] = { ...shelf, entries: nextEntries };
      set({ shelves: nextShelves });
      await persistState({
        activeSelection: get().activeSelection,
        shelves: nextShelves,
      });
      return true;
    }

    const nextEntry: CustomHeroEntry = {
      entryId,
      kind: 'album',
      title: safeAlbumName,
      subtitle: `${safeArtist} · ${cleanTracks.length} 首`,
      coverUrl: coverUrl || cleanTracks.find((t) => t.coverUrl)?.coverUrl,
      primaryTrack: cleanTracks[0],
      tracks: cleanTracks,
      addedAt: Date.now(),
    };

    nextShelves[shelfIdx] = {
      ...shelf,
      entries: [nextEntry, ...shelf.entries].slice(
        0,
        MAX_CUSTOM_ENTRIES_PER_SHELF
      ),
    };
    set({ shelves: nextShelves });
    await persistState({
      activeSelection: get().activeSelection,
      shelves: nextShelves,
    });
    return true;
  },

  addAlbumsBatch: async (shelfId, albums) => {
    const current = get().shelves;
    const shelfIdx = current.findIndex((s) => s.id === shelfId);
    if (shelfIdx < 0) return 0;

    const shelf = current[shelfIdx];
    const nextEntries = [...shelf.entries];
    const indexById = new Map<string, number>();
    nextEntries.forEach((e, i) => indexById.set(e.entryId, i));

    let addedOrUpdatedCount = 0;
    const now = Date.now();

    for (let i = 0; i < albums.length; i += 1) {
      const album = albums[i];
      const cleanTracks = album.tracks.filter(
        (t) => t.pluginId !== LEGACY_MOCK_PLUGIN_ID
      );
      if (cleanTracks.length === 0) continue;

      const safeAlbumName =
        album.albumName.trim() ||
        cleanTracks[0].album?.trim() ||
        cleanTracks[0].title;
      const safeArtist =
        album.artist.trim() || cleanTracks[0].artist || '未知歌手';
      const entryId = buildCustomAlbumEntryId(
        album.pluginId,
        safeAlbumName,
        safeArtist
      );
      const existingIdx = indexById.get(entryId);

      if (existingIdx !== undefined) {
        const existing = nextEntries[existingIdx];
        const mergedTracks = [...existing.tracks];
        let addedNew = false;
        for (const t of cleanTracks) {
          if (
            !mergedTracks.some(
              (m) => m.id === t.id && m.pluginId === t.pluginId
            )
          ) {
            mergedTracks.push(t);
            addedNew = true;
          }
        }
        if (addedNew) {
          nextEntries[existingIdx] = {
            ...existing,
            coverUrl:
              existing.coverUrl || album.coverUrl || mergedTracks[0]?.coverUrl,
            tracks: mergedTracks,
            subtitle: `${safeArtist} · ${mergedTracks.length} 首`,
          };
          addedOrUpdatedCount += 1;
        }
        continue;
      }

      const nextEntry: CustomHeroEntry = {
        entryId,
        kind: 'album',
        title: safeAlbumName,
        subtitle: `${safeArtist} · ${cleanTracks.length} 首`,
        coverUrl:
          album.coverUrl || cleanTracks.find((t) => t.coverUrl)?.coverUrl,
        primaryTrack: cleanTracks[0],
        tracks: cleanTracks,
        addedAt: now + i,
      };
      indexById.set(entryId, nextEntries.length);
      nextEntries.push(nextEntry);
      addedOrUpdatedCount += 1;
    }

    if (addedOrUpdatedCount === 0) return 0;

    const nextShelves = [...current];
    nextShelves[shelfIdx] = {
      ...shelf,
      entries: nextEntries.slice(0, MAX_CUSTOM_ENTRIES_PER_SHELF),
    };
    set({ shelves: nextShelves });
    await persistState({
      activeSelection: get().activeSelection,
      shelves: nextShelves,
    });
    return addedOrUpdatedCount;
  },

  removeEntry: async (shelfId, entryId) => {
    const current = get().shelves;
    const shelfIdx = current.findIndex((s) => s.id === shelfId);
    if (shelfIdx < 0) return;

    const shelf = current[shelfIdx];
    const nextEntries = shelf.entries.filter((item) => item.entryId !== entryId);
    if (nextEntries.length === shelf.entries.length) return;

    const nextShelves = [...current];
    nextShelves[shelfIdx] = { ...shelf, entries: nextEntries };
    set({ shelves: nextShelves });
    await persistState({
      activeSelection: get().activeSelection,
      shelves: nextShelves,
    });
  },

  removeEntriesBatch: async (shelfId, entryIds) => {
    const current = get().shelves;
    const shelfIdx = current.findIndex((s) => s.id === shelfId);
    if (shelfIdx < 0 || entryIds.length === 0) return;

    const idSet = new Set(entryIds);
    const shelf = current[shelfIdx];
    const nextEntries = shelf.entries.filter((item) => !idSet.has(item.entryId));
    if (nextEntries.length === shelf.entries.length) return;

    const nextShelves = [...current];
    nextShelves[shelfIdx] = { ...shelf, entries: nextEntries };
    set({ shelves: nextShelves });
    await persistState({
      activeSelection: get().activeSelection,
      shelves: nextShelves,
    });
  },

  moveEntry: async (shelfId, entryId, direction) => {
    const current = get().shelves;
    const shelfIdx = current.findIndex((s) => s.id === shelfId);
    if (shelfIdx < 0) return;

    const entries = [...current[shelfIdx].entries];
    const idx = entries.findIndex((item) => item.entryId === entryId);
    if (idx < 0) return;

    if (direction === 'top') {
      if (idx === 0) return;
      const [item] = entries.splice(idx, 1);
      entries.unshift(item);
    } else if (direction === 'up') {
      if (idx === 0) return;
      [entries[idx - 1], entries[idx]] = [entries[idx], entries[idx - 1]];
    } else if (direction === 'down') {
      if (idx >= entries.length - 1) return;
      [entries[idx + 1], entries[idx]] = [entries[idx], entries[idx + 1]];
    }

    const nextShelves = [...current];
    nextShelves[shelfIdx] = { ...current[shelfIdx], entries };
    set({ shelves: nextShelves });
    await persistState({
      activeSelection: get().activeSelection,
      shelves: nextShelves,
    });
  },

  clearEntries: async (shelfId) => {
    const current = get().shelves;
    const shelfIdx = current.findIndex((s) => s.id === shelfId);
    if (shelfIdx < 0 || current[shelfIdx].entries.length === 0) return;

    const nextShelves = [...current];
    nextShelves[shelfIdx] = { ...current[shelfIdx], entries: [] };
    set({ shelves: nextShelves });
    await persistState({
      activeSelection: get().activeSelection,
      shelves: nextShelves,
    });
  },
}));
