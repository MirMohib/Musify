import * as Device from 'expo-device';
import { create } from 'zustand';

import { logHealth, logPlay } from '@/services/analytics/eventLogger';
import { audioService } from '@/services/audio/AudioService';
import { pickAutoplayNextTrack } from '@/services/recommendations/listeningRecommendations';
import { OfflineModeError, resolvePlayableUri } from '@/services/sources/sourceRegistry';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { RepeatMode, Track } from '@/types/music';

export type SleepTimerMode = 'off' | 'duration' | 'end_of_track';

function getDefaultDeviceName(): string {
  try {
    return Device.deviceName || Device.modelName || 'This Phone';
  } catch {
    return 'This Phone';
  }
}

interface PlayerState {
  currentTrack: Track | null;
  queue: Track[];
  currentIndex: number;
  playHistory: number[];
  loadedTrackId: string | null;
  contextTitle: string;
  isPlaying: boolean;
  isBuffering: boolean;
  positionMs: number;
  durationMs: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  activeDeviceName: string;
  sleepTimerEndsAt: number | null;
  sleepTimerMode: SleepTimerMode;
  playbackError: string | null;
  initialized: boolean;

  initAudio: () => void;
  playTrack: (
    track: Track,
    queue?: Track[],
    contextTitle?: string,
    options?: { recordHistory?: boolean }
  ) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  seekTo: (positionMs: number) => Promise<void>;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  clearUpcomingQueue: () => void;
  setActiveDevice: (name: string) => void;
  setSleepTimer: (minutes: number | null) => void;
  setSleepTimerEndOfTrack: () => void;
  updateTrackColor: (trackId: string, dominantColor: string) => void;
  clearError: () => void;
}

let sleepTimerHandle: ReturnType<typeof setTimeout> | null = null;
let audioUnsubscribe: (() => void) | null = null;
let playRequestSeq = 0;
let pendingSeek: { targetMs: number; until: number } | null = null;

function getActivePendingSeek(): { targetMs: number; until: number } | null {
  return pendingSeek && Date.now() < pendingSeek.until ? pendingSeek : null;
}

function stripDeletedDownloadAssets(track: Track, deletedIds: Set<string>): Track {
  if (!deletedIds.has(track.id)) return track;
  return {
    ...track,
    localArtworkUri: undefined,
    localUri: track.sourceId === 'local' ? track.localUri : undefined,
  };
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrack: null,
  queue: [],
  currentIndex: 0,
  playHistory: [],
  loadedTrackId: null,
  contextTitle: '',
  isPlaying: false,
  isBuffering: false,
  positionMs: 0,
  durationMs: 0,
  shuffle: false,
  repeatMode: 'off',
  activeDeviceName: getDefaultDeviceName(),
  sleepTimerEndsAt: null,
  sleepTimerMode: 'off',
  playbackError: null,
  initialized: false,

  initAudio: () => {
    if (get().initialized) return;
    audioService.initialize().catch(() => {});
    audioUnsubscribe?.();
    audioUnsubscribe = audioService.subscribe((status) => {
      const current = get().currentTrack;
      let effectivePositionMs = status.positionMs;
      if (pendingSeek) {
        const caughtUp = Math.abs(status.positionMs - pendingSeek.targetMs) <= 1500;
        if (caughtUp || Date.now() >= pendingSeek.until) {
          pendingSeek = null;
        } else {
          effectivePositionMs = pendingSeek.targetMs;
        }
      }

      set({
        isPlaying: status.isPlaying,
        isBuffering: status.isBuffering,
        positionMs: effectivePositionMs,
        durationMs: status.durationMs > 0 ? status.durationMs : current?.durationMs ?? 0,
        playbackError: status.error,
      });

      if (status.didJustFinish) {
        const { repeatMode, sleepTimerMode } = get();
        if (sleepTimerMode === 'end_of_track') {
          audioService.pause().catch(() => {});
          audioService.seekTo(0).catch(() => {});
          set({
            isPlaying: false,
            positionMs: 0,
            sleepTimerMode: 'off',
            sleepTimerEndsAt: null,
          });
        } else if (repeatMode === 'one' && current) {
          get().seekTo(0).then(() => audioService.play());
        } else {
          get().next();
        }
      }
    });
    set({ initialized: true });
  },

  playTrack: async (track, queue, contextTitle, options) => {
    get().initAudio();
    const requestSeq = ++playRequestSeq;
    pendingSeek = null;
    const activeQueue = queue && queue.length > 0 ? queue : [track];
    const foundIndex = activeQueue.findIndex((t) => t.id === track.id);
    const nextIndex = foundIndex >= 0 ? foundIndex : 0;
    const recordHistory = options?.recordHistory ?? true;

    set((state) => {
      const sameQueue =
        state.queue.length === activeQueue.length &&
        state.queue.every((item, idx) => item.id === activeQueue[idx]?.id);
      const nextHistory =
        recordHistory && sameQueue && state.currentTrack && state.currentIndex !== nextIndex
          ? [...state.playHistory, state.currentIndex].slice(-50)
          : sameQueue
            ? state.playHistory
            : [];

      return {
        currentTrack: track,
        queue: activeQueue,
        currentIndex: nextIndex,
        playHistory: nextHistory,
        loadedTrackId: null,
        contextTitle: contextTitle ?? track.album ?? track.artist,
        positionMs: 0,
        durationMs: track.durationMs,
        isBuffering: true,
        playbackError: null,
      };
    });

    try {
      const settings = useSettingsStore.getState().settings;
      const downloadRec = useDownloadStore.getState().downloads[track.id];
      const playableUri = await resolvePlayableUri(track, settings, downloadRec);
      if (requestSeq !== playRequestSeq) return;

      await audioService.loadAndPlay(playableUri, track);
      if (requestSeq !== playRequestSeq) return;

      const activeSeek = getActivePendingSeek();
      if (activeSeek) {
        await audioService.seekTo(activeSeek.targetMs);
      }

      logPlay(track);
      if (downloadRec?.status !== 'completed') logHealth(track.sourceId, 'stream_ok');
      useLibraryStore.getState().recordPlayed(track).catch(() => {});
      set({ isPlaying: true, isBuffering: false, loadedTrackId: track.id });
    } catch (err) {
      if (requestSeq !== playRequestSeq) return;
      if (err instanceof Error && err.name === 'AbortError') return;

      // Retry once with a freshly resolved stream URL if cached stream URL failed
      try {
        const settings = useSettingsStore.getState().settings;
        if (!settings.offlineOnly && track.sourceId !== 'local') {
          const downloadRec = useDownloadStore.getState().downloads[track.id];
          const freshUri = await resolvePlayableUri(
            { ...track, streamUrl: undefined },
            settings,
            downloadRec
          );
          if (requestSeq !== playRequestSeq) return;
          if (freshUri && freshUri !== track.streamUrl) {
            await audioService.loadAndPlay(freshUri, track);
            if (requestSeq !== playRequestSeq) return;
            logPlay(track);
            logHealth(track.sourceId, 'stream_ok');
            useLibraryStore.getState().recordPlayed(track).catch(() => {});
            set({
              isPlaying: true,
              isBuffering: false,
              loadedTrackId: track.id,
              playbackError: null,
            });
            return;
          }
        }
      } catch {
        // Fall through to report initial or retry failure cleanly
      }

      if (requestSeq !== playRequestSeq) return;
      if (!(err instanceof OfflineModeError)) {
        logHealth(track.sourceId, 'stream_fail');
      }
      set({
        isPlaying: false,
        isBuffering: false,
        loadedTrackId: null,
        playbackError: err instanceof Error ? err.message : 'Unable to play this track.',
      });
    }
  },

  togglePlayPause: async () => {
    get().initAudio();
    const { isPlaying, currentTrack, queue, contextTitle, loadedTrackId } = get();
    if (!currentTrack) return;

    if (loadedTrackId !== currentTrack.id) {
      await get().playTrack(currentTrack, queue, contextTitle);
      return;
    }

    if (isPlaying) {
      await audioService.pause();
      set({ isPlaying: false });
    } else {
      await audioService.play();
      set({ isPlaying: true });
    }
  },

  next: async () => {
    const {
      currentTrack,
      queue,
      currentIndex,
      shuffle,
      repeatMode,
      contextTitle,
      playHistory,
    } = get();
    if (queue.length === 0) return;

    const tryAutoplayNext = async (): Promise<boolean> => {
      const settings = useSettingsStore.getState().settings;
      if (!settings.autoplaySimilar || !currentTrack) return false;

      const seqSnapshot = playRequestSeq;
      const libraryState = useLibraryStore.getState();
      const downloads = useDownloadStore.getState().downloads;
      const seenIds = new Set<string>();
      const existingCatalog: Track[] = [];
      for (const item of [
        ...libraryState.relatedFeed.tracks,
        ...libraryState.discoveryFeed.allTracks,
        ...Object.values(libraryState.tracksById),
      ]) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
        existingCatalog.push(item);
      }

      const candidate = await pickAutoplayNextTrack({
        currentTrack,
        queue,
        existingCatalog,
        offlineOnly: settings.offlineOnly,
        dataSaver: settings.dataSaver,
        allowRemoteFetch: libraryState.isHydrated && !settings.offlineOnly,
        filterOptions: {
          explicitContent: settings.explicitContent,
          hiddenTrackIds: libraryState.hiddenTrackIds,
        },
        isOfflineAvailable: (t) =>
          t.sourceId === 'local' || downloads[t.id]?.status === 'completed',
      });

      if (seqSnapshot !== playRequestSeq || !candidate) {
        return false;
      }

      useLibraryStore.getState().registerTracks([candidate]);
      const latestQueue = get().queue;
      const expandedQueue = latestQueue.some((t) => t.id === candidate.id)
        ? latestQueue
        : [...latestQueue, candidate];
      await get().playTrack(candidate, expandedQueue, contextTitle || 'Endless Mix');
      return true;
    };

    let nextIndex = currentIndex + 1;
    if (shuffle && queue.length > 1) {
      const recentSet = new Set([currentIndex, ...playHistory.slice(-(queue.length - 1))]);
      const unplayedIndices: number[] = [];
      for (let i = 0; i < queue.length; i++) {
        if (!recentSet.has(i)) unplayedIndices.push(i);
      }

      if (unplayedIndices.length > 0) {
        nextIndex = unplayedIndices[Math.floor(Math.random() * unplayedIndices.length)];
      } else if (repeatMode === 'all') {
        do {
          nextIndex = Math.floor(Math.random() * queue.length);
        } while (nextIndex === currentIndex);
      } else {
        if (await tryAutoplayNext()) return;
        await audioService.pause();
        await audioService.seekTo(0);
        set({ isPlaying: false, positionMs: 0, playHistory: [] });
        return;
      }
    } else if (nextIndex >= queue.length) {
      if (repeatMode === 'all') {
        nextIndex = 0;
      } else {
        if (await tryAutoplayNext()) return;
        await audioService.pause();
        await audioService.seekTo(0);
        set({ isPlaying: false, positionMs: 0 });
        return;
      }
    }

    const nextTrack = queue[nextIndex];
    if (nextTrack) {
      await get().playTrack(nextTrack, queue, contextTitle);
    }
  },

  previous: async () => {
    const { queue, currentIndex, positionMs, contextTitle, repeatMode, shuffle, playHistory } =
      get();
    if (queue.length === 0) return;

    if (positionMs > 3000) {
      await get().seekTo(0);
      return;
    }

    if (shuffle && playHistory.length > 0) {
      const prevIndex = playHistory[playHistory.length - 1];
      const prevTrack = queue[prevIndex];
      if (prevTrack) {
        set({ playHistory: playHistory.slice(0, -1) });
        await get().playTrack(prevTrack, queue, contextTitle, { recordHistory: false });
        return;
      }
    }

    if (currentIndex === 0 && repeatMode !== 'all') {
      await get().seekTo(0);
      return;
    }

    const prevIndex = currentIndex > 0 ? currentIndex - 1 : queue.length - 1;
    const prevTrack = queue[prevIndex];
    if (prevTrack) {
      await get().playTrack(prevTrack, queue, contextTitle, { recordHistory: false });
    }
  },

  seekTo: async (positionMs) => {
    get().initAudio();
    const targetMs = Math.max(0, Math.round(positionMs));
    pendingSeek = { targetMs, until: Date.now() + 1800 };
    set({ positionMs: targetMs });
    await audioService.seekTo(targetMs);
  },

  toggleShuffle: () => {
    set((state) => ({ shuffle: !state.shuffle }));
  },

  cycleRepeatMode: () => {
    set((state) => {
      const order: RepeatMode[] = ['off', 'all', 'one'];
      const next = order[(order.indexOf(state.repeatMode) + 1) % order.length];
      return { repeatMode: next };
    });
  },

  addToQueue: (track) => {
    useLibraryStore.getState().registerTracks([track]);
    set((state) => {
      if (state.queue.length === 0) {
        return { queue: [track], currentTrack: track, currentIndex: 0 };
      }
      return { queue: [...state.queue, track] };
    });
  },

  removeFromQueue: (index) => {
    set((state) => {
      if (index === state.currentIndex || index < 0 || index >= state.queue.length) {
        return state;
      }
      const nextQueue = state.queue.filter((_, i) => i !== index);
      const nextCurrentIndex =
        index < state.currentIndex ? state.currentIndex - 1 : state.currentIndex;
      return { queue: nextQueue, currentIndex: nextCurrentIndex };
    });
  },

  moveQueueItem: (fromIndex, toIndex) => {
    set((state) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.queue.length ||
        toIndex >= state.queue.length
      ) {
        return state;
      }
      const nextQueue = [...state.queue];
      const [moved] = nextQueue.splice(fromIndex, 1);
      nextQueue.splice(toIndex, 0, moved);

      const currentTrackId = state.currentTrack?.id;
      const nextCurrentIndex = currentTrackId
        ? nextQueue.findIndex((t) => t.id === currentTrackId)
        : state.currentIndex;

      return {
        queue: nextQueue,
        currentIndex: nextCurrentIndex >= 0 ? nextCurrentIndex : 0,
      };
    });
  },

  clearUpcomingQueue: () => {
    set((state) => {
      if (!state.currentTrack) return { queue: [], currentIndex: 0 };
      return { queue: [state.currentTrack], currentIndex: 0 };
    });
  },

  setActiveDevice: (name) => {
    set({ activeDeviceName: name });
  },

  setSleepTimer: (minutes) => {
    if (sleepTimerHandle) {
      clearTimeout(sleepTimerHandle);
      sleepTimerHandle = null;
    }
    if (!minutes || minutes <= 0) {
      set({ sleepTimerEndsAt: null, sleepTimerMode: 'off' });
      return;
    }
    const endsAt = Date.now() + minutes * 60 * 1000;
    set({ sleepTimerEndsAt: endsAt, sleepTimerMode: 'duration' });
    sleepTimerHandle = setTimeout(() => {
      audioService.pause().catch(() => {});
      set({ isPlaying: false, sleepTimerEndsAt: null, sleepTimerMode: 'off' });
    }, minutes * 60 * 1000);
  },

  setSleepTimerEndOfTrack: () => {
    if (sleepTimerHandle) {
      clearTimeout(sleepTimerHandle);
      sleepTimerHandle = null;
    }
    set({ sleepTimerEndsAt: null, sleepTimerMode: 'end_of_track' });
  },

  updateTrackColor: (trackId, dominantColor) => {
    set((state) => ({
      currentTrack:
        state.currentTrack?.id === trackId
          ? { ...state.currentTrack, dominantColor }
          : state.currentTrack,
      queue: state.queue.map((t) =>
        t.id === trackId ? { ...t, dominantColor } : t
      ),
    }));
  },

  clearError: () => set({ playbackError: null }),
}));

useDownloadStore.subscribe((state, prevState) => {
  const deletedIds = new Set<string>();
  for (const id of Object.keys(prevState.downloads)) {
    if (!state.downloads[id]) {
      deletedIds.add(id);
    }
  }
  if (deletedIds.size === 0) return;

  usePlayerStore.setState((player) => {
    const hasMatch =
      (player.currentTrack && deletedIds.has(player.currentTrack.id)) ||
      player.queue.some((t) => deletedIds.has(t.id));
    if (!hasMatch) return player;
    return {
      currentTrack: player.currentTrack
        ? stripDeletedDownloadAssets(player.currentTrack, deletedIds)
        : null,
      queue: player.queue.map((t) => stripDeletedDownloadAssets(t, deletedIds)),
    };
  });
});
