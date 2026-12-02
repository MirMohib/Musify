import { Platform } from 'react-native';
import { create } from 'zustand';

import {
  importDeviceAudioFiles,
  scanDeviceAudio,
} from '@/services/sources/localSource';
import {
  buildListeningSeeds,
  buildRelatedAlbums,
  fetchRelatedListeningFeed,
  rankRelatedTracks,
  type RelatedListeningFeed,
} from '@/services/recommendations/listeningRecommendations';
import {
  fetchDiscoveryFeed,
  filterVisibleTracks,
  type DiscoveryFeed,
} from '@/services/sources/sourceRegistry';
import {
  addRecentSearchDb,
  clearRecentSearchesDb,
  getAllStoredTracks,
  getKvJson,
  getLikedTrackIds,
  getPlayCountsDb,
  getPlaylists,
  getRecentlyPlayedIds,
  getRecentSearchesDb,
  purgeLegacySeededData,
  recordRecentlyPlayedDb,
  removePlaylist,
  savePlaylist,
  setKvJson,
  setTrackLikedDb,
  upsertTrack,
  upsertTracks,
  type RecentSearchItem,
} from '@/services/storage/database';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Playlist, Track } from '@/types/music';

const CLEAN_V2_KEY = 'musify_clean_v2';
const HIDDEN_TRACKS_KEY = 'musify_hidden_tracks_v1';
const FOLLOWED_ARTISTS_KEY = 'musify_followed_artists_v1';

interface LibraryState {
  tracksById: Record<string, Track>;
  playlists: Playlist[];
  likedTrackIds: string[];
  recentlyPlayedIds: string[];
  playCountsByTrackId: Record<string, number>;
  followedArtists: string[];
  discoveryFeed: DiscoveryFeed;
  relatedFeed: RelatedListeningFeed;
  isLoadingFeed: boolean;
  isScanningDevice: boolean;
  deviceScanMessage: string | null;
  recentSearches: RecentSearchItem[];
  hiddenTrackIds: string[];
  isHydrated: boolean;

  hydrate: () => Promise<void>;
  registerTracks: (tracks: Track[]) => void;
  clearTrackDownloadAssets: (trackIds: string[]) => void;
  updateTrackColor: (trackId: string, dominantColor: string) => Promise<void>;
  toggleLike: (track: Track) => Promise<boolean>;
  likeAllTracks: (tracks: Track[]) => Promise<void>;
  hideTrack: (trackId: string) => Promise<void>;
  unhideTrack: (trackId: string) => Promise<void>;
  toggleFollowArtist: (artistName: string) => Promise<boolean>;
  recordPlayed: (track: Track) => Promise<void>;

  createPlaylist: (name: string, description?: string) => Promise<Playlist>;
  updatePlaylist: (id: string, name: string, description?: string) => Promise<void>;
  deletePlaylist: (id: string) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;

  importLocalMusic: () => Promise<{ imported: Track[]; canceled: boolean }>;
  rescanDeviceMusic: (promptPermission?: boolean) => Promise<{ count: number; message?: string }>;

  addRecentSearch: (item: Omit<RecentSearchItem, 'searchedAt'>) => Promise<void>;
  clearRecentSearches: () => Promise<void>;
  refreshDiscovery: () => Promise<void>;
  refreshRelatedRecommendations: () => Promise<void>;
}

const RELATED_REFRESH_COOLDOWN_MS = 20000;
let lastRelatedFetchAt = 0;

const EMPTY_FEED: DiscoveryFeed = {
  audiusTracks: [],
  jamendoTracks: [],
  archiveTracks: [],
  hearthisTracks: [],
  customTracks: [],
  recommendedTracks: [],
  allTracks: [],
};

const EMPTY_RELATED_FEED: RelatedListeningFeed = {
  seedLabel: null,
  tracks: [],
  albums: [],
};

function collectListeningHistory(
  tracksById: Record<string, Track>,
  recentlyPlayedIds: string[],
  likedTrackIds: string[]
): Track[] {
  const seen = new Set<string>();
  const list: Track[] = [];
  for (const id of [...recentlyPlayedIds, ...likedTrackIds]) {
    if (seen.has(id)) continue;
    seen.add(id);
    const track = tracksById[id];
    if (track) list.push(track);
  }
  return list;
}

function buildLocalRelatedSnapshot(
  tracksById: Record<string, Track>,
  recentlyPlayedIds: string[],
  likedTrackIds: string[],
  discoveryTracks: Track[],
  explicitContent: boolean,
  hiddenTrackIds: string[],
  followedArtists: string[] = []
): RelatedListeningFeed {
  const historyTracks = collectListeningHistory(tracksById, recentlyPlayedIds, likedTrackIds);
  const { seedLabel, seedTracks } = buildListeningSeeds(historyTracks);
  if (seedTracks.length === 0) return EMPTY_RELATED_FEED;

  const candidates = filterVisibleTracks([...discoveryTracks, ...Object.values(tracksById)], {
    explicitContent,
    hiddenTrackIds,
    excludeSourceIds: ['radio'],
  });
  const tracks = rankRelatedTracks(candidates, seedTracks, 14, followedArtists);
  const albums = buildRelatedAlbums(tracks, seedTracks, 10);
  return { seedLabel, tracks, albums };
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  tracksById: {},
  playlists: [],
  likedTrackIds: [],
  recentlyPlayedIds: [],
  playCountsByTrackId: {},
  followedArtists: [],
  discoveryFeed: EMPTY_FEED,
  relatedFeed: EMPTY_RELATED_FEED,
  isLoadingFeed: false,
  isScanningDevice: false,
  deviceScanMessage: null,
  recentSearches: [],
  hiddenTrackIds: [],
  isHydrated: false,

  hydrate: async () => {
    const cleaned = await getKvJson<boolean>(CLEAN_V2_KEY);
    if (!cleaned) {
      await purgeLegacySeededData();
      await setKvJson(CLEAN_V2_KEY, true);
    }

    const [
      storedTracks,
      playlists,
      likedTrackIds,
      recentlyPlayedIds,
      recentSearches,
      playCountsByTrackId,
      savedHidden,
      savedFollowed,
    ] = await Promise.all([
      getAllStoredTracks(),
      getPlaylists(),
      getLikedTrackIds(),
      getRecentlyPlayedIds(30),
      getRecentSearchesDb(15),
      getPlayCountsDb(),
      getKvJson<string[]>(HIDDEN_TRACKS_KEY),
      getKvJson<string[]>(FOLLOWED_ARTISTS_KEY),
    ]);

    const tracksById: Record<string, Track> = {};
    for (const t of storedTracks) {
      tracksById[t.id] = t;
    }

    const hiddenList = Array.isArray(savedHidden) ? savedHidden : [];
    const followedList = Array.isArray(savedFollowed) ? savedFollowed : [];
    const settingsSnapshot = useSettingsStore.getState().settings;
    const localRelated = buildLocalRelatedSnapshot(
      tracksById,
      recentlyPlayedIds,
      likedTrackIds,
      [],
      settingsSnapshot.explicitContent,
      hiddenList,
      followedList
    );

    set({
      tracksById,
      playlists,
      likedTrackIds,
      recentlyPlayedIds,
      playCountsByTrackId,
      followedArtists: followedList,
      hiddenTrackIds: hiddenList,
      recentSearches,
      relatedFeed: localRelated,
      isHydrated: true,
    });

    // Automatically scan local device audio files on mobile startup;
    // on web/desktop, stored local tracks are already loaded above without popping open an OS folder dialog.
    if (Platform.OS !== 'web') {
      get()
        .rescanDeviceMusic(true)
        .catch(() => {});
    }

    // Fetch live remote recommendations unless offlineOnly is active
    const offlineOnly = useSettingsStore.getState().settings.offlineOnly;
    if (!offlineOnly) {
      get()
        .refreshDiscovery()
        .catch(() => {});
    }
  },

  registerTracks: (tracks) => {
    set((state) => {
      const next = { ...state.tracksById };
      for (const t of tracks) {
        next[t.id] = {
          ...next[t.id],
          ...t,
          artworkAsset: t.artworkAsset ?? next[t.id]?.artworkAsset,
          dominantColor: t.dominantColor ?? next[t.id]?.dominantColor,
        };
      }
      return { tracksById: next };
    });
  },

  clearTrackDownloadAssets: (trackIds) => {
    if (trackIds.length === 0) return;
    set((state) => {
      const next = { ...state.tracksById };
      let changed = false;
      for (const id of trackIds) {
        const existing = next[id];
        if (!existing) continue;
        changed = true;
        next[id] = {
          ...existing,
          localArtworkUri: undefined,
          localUri: existing.sourceId === 'local' ? existing.localUri : undefined,
        };
      }
      if (!changed) return state;
      const clearList = (list: Track[]) =>
        list.map((t) => (trackIds.includes(t.id) ? next[t.id] ?? t : t));
      return {
        tracksById: next,
        discoveryFeed: {
          audiusTracks: clearList(state.discoveryFeed.audiusTracks),
          jamendoTracks: clearList(state.discoveryFeed.jamendoTracks),
          archiveTracks: clearList(state.discoveryFeed.archiveTracks),
          hearthisTracks: clearList(state.discoveryFeed.hearthisTracks),
          customTracks: clearList(state.discoveryFeed.customTracks),
          recommendedTracks: clearList(state.discoveryFeed.recommendedTracks),
          allTracks: clearList(state.discoveryFeed.allTracks),
        },
      };
    });
  },

  updateTrackColor: async (trackId, dominantColor) => {
    const existing = get().tracksById[trackId];
    if (!existing || existing.dominantColor === dominantColor) return;
    const updated: Track = { ...existing, dominantColor };
    set((state) => ({
      tracksById: { ...state.tracksById, [trackId]: updated },
      discoveryFeed: {
        ...state.discoveryFeed,
        audiusTracks: state.discoveryFeed.audiusTracks.map((t) =>
          t.id === trackId ? { ...t, dominantColor } : t
        ),
        jamendoTracks: state.discoveryFeed.jamendoTracks.map((t) =>
          t.id === trackId ? { ...t, dominantColor } : t
        ),
        archiveTracks: state.discoveryFeed.archiveTracks.map((t) =>
          t.id === trackId ? { ...t, dominantColor } : t
        ),
        hearthisTracks: state.discoveryFeed.hearthisTracks.map((t) =>
          t.id === trackId ? { ...t, dominantColor } : t
        ),
        customTracks: state.discoveryFeed.customTracks.map((t) =>
          t.id === trackId ? { ...t, dominantColor } : t
        ),
        recommendedTracks: state.discoveryFeed.recommendedTracks.map((t) =>
          t.id === trackId ? { ...t, dominantColor } : t
        ),
        allTracks: state.discoveryFeed.allTracks.map((t) =>
          t.id === trackId ? { ...t, dominantColor } : t
        ),
      },
    }));
    await upsertTrack(updated).catch(() => {});
  },

  toggleLike: async (track) => {
    const prevLiked = get().likedTrackIds;
    const isLiked = prevLiked.includes(track.id);
    const nextLiked = isLiked
      ? prevLiked.filter((id) => id !== track.id)
      : [track.id, ...prevLiked];

    // Optimistic UI update
    set((state) => ({
      tracksById: { ...state.tracksById, [track.id]: track },
      likedTrackIds: nextLiked,
    }));

    try {
      await upsertTrack(track);
      await setTrackLikedDb(track.id, !isLiked);
      return !isLiked;
    } catch (err) {
      // Roll back on persistence failure
      set({ likedTrackIds: prevLiked });
      throw err;
    }
  },

  likeAllTracks: async (tracks) => {
    await upsertTracks(tracks);
    const existing = new Set(get().likedTrackIds);
    for (const t of tracks) {
      if (!existing.has(t.id)) {
        existing.add(t.id);
        await setTrackLikedDb(t.id, true);
      }
    }
    get().registerTracks(tracks);
    set({ likedTrackIds: Array.from(existing) });
  },

  hideTrack: async (trackId) => {
    const prev = get().hiddenTrackIds;
    if (prev.includes(trackId)) return;
    const nextHidden = [...prev, trackId];
    const withoutHidden = (list: Track[]) => list.filter((t) => t.id !== trackId);
    set((state) => ({
      hiddenTrackIds: nextHidden,
      discoveryFeed: {
        audiusTracks: withoutHidden(state.discoveryFeed.audiusTracks),
        jamendoTracks: withoutHidden(state.discoveryFeed.jamendoTracks),
        archiveTracks: withoutHidden(state.discoveryFeed.archiveTracks),
        hearthisTracks: withoutHidden(state.discoveryFeed.hearthisTracks),
        customTracks: withoutHidden(state.discoveryFeed.customTracks),
        recommendedTracks: withoutHidden(state.discoveryFeed.recommendedTracks),
        allTracks: withoutHidden(state.discoveryFeed.allTracks),
      },
      relatedFeed: {
        ...state.relatedFeed,
        tracks: withoutHidden(state.relatedFeed.tracks),
      },
    }));
    await setKvJson(HIDDEN_TRACKS_KEY, nextHidden).catch(() => {});
  },

  unhideTrack: async (trackId) => {
    const nextHidden = get().hiddenTrackIds.filter((id) => id !== trackId);
    set({ hiddenTrackIds: nextHidden });
    await setKvJson(HIDDEN_TRACKS_KEY, nextHidden).catch(() => {});
  },

  toggleFollowArtist: async (artistName) => {
    const normalized = artistName.trim();
    if (!normalized) return false;
    const prev = get().followedArtists;
    const exists = prev.some((a) => a.toLowerCase() === normalized.toLowerCase());
    const next = exists
      ? prev.filter((a) => a.toLowerCase() !== normalized.toLowerCase())
      : [...prev, normalized];
    set({ followedArtists: next });
    await setKvJson(FOLLOWED_ARTISTS_KEY, next).catch(() => {});
    return !exists;
  },

  recordPlayed: async (track) => {
    await upsertTrack(track);
    await recordRecentlyPlayedDb(track.id);
    const settings = useSettingsStore.getState().settings;
    set((state) => {
      const filtered = state.recentlyPlayedIds.filter((id) => id !== track.id);
      const nextRecentlyPlayed = [track.id, ...filtered].slice(0, 30);
      const nextTracksById = { ...state.tracksById, [track.id]: track };
      const localSnapshot = buildLocalRelatedSnapshot(
        nextTracksById,
        nextRecentlyPlayed,
        state.likedTrackIds,
        state.discoveryFeed.allTracks,
        settings.explicitContent,
        state.hiddenTrackIds,
        state.followedArtists
      );
      return {
        tracksById: nextTracksById,
        recentlyPlayedIds: nextRecentlyPlayed,
        playCountsByTrackId: {
          ...state.playCountsByTrackId,
          [track.id]: (state.playCountsByTrackId[track.id] ?? 0) + 1,
        },
        relatedFeed:
          localSnapshot.tracks.length > 0 || state.relatedFeed.tracks.length === 0
            ? localSnapshot
            : state.relatedFeed,
      };
    });

    const state = get();
    if (
      state.isHydrated &&
      !settings.offlineOnly &&
      track.sourceId !== 'radio' &&
      Date.now() - lastRelatedFetchAt >= RELATED_REFRESH_COOLDOWN_MS
    ) {
      state.refreshRelatedRecommendations().catch(() => {});
    }
  },

  createPlaylist: async (name, description) => {
    const now = Date.now();
    const playlist: Playlist = {
      id: `playlist:${now}`,
      name: name.trim() || 'My Playlist',
      description: description?.trim() || undefined,
      owner: 'You',
      trackIds: [],
      likesCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    await savePlaylist(playlist);
    set((state) => ({ playlists: [playlist, ...state.playlists] }));
    return playlist;
  },

  updatePlaylist: async (id, name, description) => {
    const target = get().playlists.find((p) => p.id === id);
    if (!target) return;
    const updated: Playlist = {
      ...target,
      name: name.trim() || target.name,
      description: description?.trim(),
      updatedAt: Date.now(),
    };
    await savePlaylist(updated);
    set((state) => ({
      playlists: state.playlists.map((p) => (p.id === id ? updated : p)),
    }));
  },

  deletePlaylist: async (id) => {
    await removePlaylist(id);
    set((state) => ({
      playlists: state.playlists.filter((p) => p.id !== id),
    }));
  },

  addTrackToPlaylist: async (playlistId, track) => {
    const prevPlaylists = get().playlists;
    const target = prevPlaylists.find((p) => p.id === playlistId);
    if (!target || target.trackIds.includes(track.id)) return;

    const updated: Playlist = {
      ...target,
      trackIds: [...target.trackIds, track.id],
      updatedAt: Date.now(),
    };

    // Optimistic UI update
    set((state) => ({
      tracksById: { ...state.tracksById, [track.id]: track },
      playlists: state.playlists.map((p) => (p.id === playlistId ? updated : p)),
    }));

    try {
      await upsertTrack(track);
      await savePlaylist(updated);
    } catch (err) {
      set({ playlists: prevPlaylists });
      throw err;
    }
  },

  removeTrackFromPlaylist: async (playlistId, trackId) => {
    const prevPlaylists = get().playlists;
    const target = prevPlaylists.find((p) => p.id === playlistId);
    if (!target) return;

    const updated: Playlist = {
      ...target,
      trackIds: target.trackIds.filter((id) => id !== trackId),
      updatedAt: Date.now(),
    };

    // Optimistic UI update
    set((state) => ({
      playlists: state.playlists.map((p) => (p.id === playlistId ? updated : p)),
    }));

    try {
      await savePlaylist(updated);
    } catch (err) {
      set({ playlists: prevPlaylists });
      throw err;
    }
  },

  importLocalMusic: async () => {
    const res = await importDeviceAudioFiles();
    if (res.imported.length > 0) {
      get().registerTracks(res.imported);
    }
    return res;
  },

  rescanDeviceMusic: async (promptPermission = true) => {
    set({ isScanningDevice: true });
    try {
      const res = await scanDeviceAudio(promptPermission);
      if (res.tracks.length > 0) {
        get().registerTracks(res.tracks);
      }
      set({ deviceScanMessage: res.message ?? null });
      return { count: res.tracks.length, message: res.message };
    } finally {
      set({ isScanningDevice: false });
    }
  },

  addRecentSearch: async (item) => {
    const fullItem: RecentSearchItem = { ...item, searchedAt: Date.now() };
    await addRecentSearchDb(fullItem);
    set((state) => ({
      recentSearches: [
        fullItem,
        ...state.recentSearches.filter((r) => r.id !== fullItem.id),
      ].slice(0, 15),
    }));
  },

  clearRecentSearches: async () => {
    await clearRecentSearchesDb();
    set({ recentSearches: [] });
  },

  refreshDiscovery: async () => {
    set({ isLoadingFeed: true });
    try {
      const { settings, profile } = useSettingsStore.getState();
      const [feed] = await Promise.all([
        fetchDiscoveryFeed({
          explicitContent: settings.explicitContent,
          hiddenTrackIds: get().hiddenTrackIds,
          dataSaver: settings.dataSaver,
          favoriteGenres: profile.favoriteArtists,
        }),
        get().refreshRelatedRecommendations(),
      ]);
      if (feed.allTracks.length > 0) {
        get().registerTracks(feed.allTracks);
      }
      set({ discoveryFeed: feed });

      const currentState = get();
      if (currentState.relatedFeed.tracks.length < 6) {
        const merged = buildLocalRelatedSnapshot(
          currentState.tracksById,
          currentState.recentlyPlayedIds,
          currentState.likedTrackIds,
          [...currentState.relatedFeed.tracks, ...feed.allTracks],
          settings.explicitContent,
          currentState.hiddenTrackIds,
          currentState.followedArtists
        );
        if (merged.tracks.length > currentState.relatedFeed.tracks.length) {
          set({ relatedFeed: merged });
        }
      }
    } finally {
      set({ isLoadingFeed: false });
    }
  },

  refreshRelatedRecommendations: async () => {
    const state = get();
    const { settings } = useSettingsStore.getState();
    const historyTracks = collectListeningHistory(
      state.tracksById,
      state.recentlyPlayedIds,
      state.likedTrackIds
    );
    if (historyTracks.length === 0) {
      set({ relatedFeed: EMPTY_RELATED_FEED });
      return;
    }

    lastRelatedFetchAt = Date.now();
    const result = await fetchRelatedListeningFeed({
      historyTracks,
      existingCatalog: [...state.discoveryFeed.allTracks, ...Object.values(state.tracksById)],
      offlineOnly: settings.offlineOnly,
      dataSaver: settings.dataSaver,
      followedArtists: state.followedArtists,
      filterOptions: {
        explicitContent: settings.explicitContent,
        hiddenTrackIds: state.hiddenTrackIds,
      },
    });
    if (result.fetchedTracks.length > 0) {
      get().registerTracks(result.fetchedTracks);
    }
    set({
      relatedFeed: {
        seedLabel: result.seedLabel,
        tracks: result.tracks,
        albums: result.albums,
      },
    });
  },
}));
