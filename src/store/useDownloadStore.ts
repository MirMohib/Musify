import { create } from 'zustand';

import {
  getDownloadedStorageBytes,
  pauseTrackDownload,
  removeTrackDownload,
  resumeTrackDownload,
  startTrackDownload,
} from '@/services/downloads/downloadManager';
import { getDownloadsDb, upsertDownloadDb } from '@/services/storage/database';
import { useLibraryStore } from '@/store/useLibraryStore';
import { areDownloadsEnabledRemotely } from '@/store/useRemoteConfigStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { DownloadRecord, Track } from '@/types/music';

const MAX_CONCURRENT_DOWNLOADS = 2;

interface DownloadState {
  downloads: Record<string, DownloadRecord>;
  totalBytesUsed: number;
  hydrate: () => Promise<void>;
  downloadTrack: (track: Track) => Promise<void>;
  pauseDownload: (trackId: string) => Promise<void>;
  resumeDownload: (track: Track) => Promise<void>;
  deleteDownload: (trackId: string) => Promise<void>;
  clearAllDownloads: () => Promise<void>;
}

function toMap(records: DownloadRecord[]): Record<string, DownloadRecord> {
  const map: Record<string, DownloadRecord> = {};
  for (const r of records) {
    map[r.trackId] = r;
  }
  return map;
}

export const useDownloadStore = create<DownloadState>((set, get) => {
  const inFlightPromises = new Map<string, Promise<void>>();
  const pendingQueue: (() => void)[] = [];
  let activeDownloadCount = 0;

  const scheduleWithLimit = <T>(fn: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const run = () => {
        activeDownloadCount++;
        fn()
          .then(resolve, reject)
          .finally(() => {
            activeDownloadCount = Math.max(0, activeDownloadCount - 1);
            const next = pendingQueue.shift();
            if (next) next();
          });
      };
      if (activeDownloadCount < MAX_CONCURRENT_DOWNLOADS) {
        run();
      } else {
        pendingQueue.push(run);
      }
    });

  const applyRecord = (record: DownloadRecord) => {
    if (record.status === 'completed' && (record.localArtworkUri || record.localUri)) {
      const existingTrack = useLibraryStore.getState().tracksById[record.trackId];
      if (existingTrack) {
        useLibraryStore.getState().registerTracks([
          {
            ...existingTrack,
            localUri: record.localUri ?? existingTrack.localUri,
            localArtworkUri: record.localArtworkUri ?? existingTrack.localArtworkUri,
          },
        ]);
      }
    }
    set((state) => {
      const next = { ...state.downloads };
      if (record.status === 'cancelled') {
        delete next[record.trackId];
      } else {
        next[record.trackId] = record;
      }
      return {
        downloads: next,
        totalBytesUsed: getDownloadedStorageBytes(next),
      };
    });
  };

  return {
    downloads: {},
    totalBytesUsed: 0,

    hydrate: async () => {
      const list = await getDownloadsDb();
      const interrupted: DownloadRecord[] = [];
      // Normalize any interrupted in-flight downloads from a previous session to paused
      const normalized = list.map((r) => {
        if (r.status === 'downloading' || r.status === 'queued') {
          const paused: DownloadRecord = { ...r, status: 'paused', updatedAt: Date.now() };
          interrupted.push(paused);
          return paused;
        }
        return r;
      });
      if (interrupted.length > 0) {
        Promise.all(interrupted.map((r) => upsertDownloadDb(r))).catch(() => {});
      }
      const map = toMap(normalized);
      set({
        downloads: map,
        totalBytesUsed: getDownloadedStorageBytes(map),
      });
    },

    downloadTrack: (track) => {
      const existingPromise = inFlightPromises.get(track.id);
      if (existingPromise) return existingPromise;

      const existing = get().downloads[track.id];
      if (existing?.status === 'completed' || existing?.status === 'downloading') {
        return Promise.resolve();
      }
      if (!areDownloadsEnabledRemotely()) {
        return Promise.reject(
          new Error('Downloads are temporarily turned off. You can still stream this track.')
        );
      }

      const now = Date.now();
      applyRecord({
        trackId: track.id,
        status: 'queued',
        progress: 0,
        bytesWritten: 0,
        totalBytes: 0,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      });

      const taskPromise = scheduleWithLimit(async () => {
        // Skip if deleted/cancelled while waiting in queue
        if (get().downloads[track.id]?.status !== 'queued') return;
        const settings = useSettingsStore.getState().settings;
        try {
          await startTrackDownload(track, settings, get().downloads, applyRecord);
        } catch (err) {
          // Ensure queued record doesn't linger on pre-start validation failures
          if (get().downloads[track.id]?.status === 'queued') {
            set((state) => {
              const next = { ...state.downloads };
              delete next[track.id];
              return { downloads: next, totalBytesUsed: getDownloadedStorageBytes(next) };
            });
          }
          throw err;
        }
      }).finally(() => {
        inFlightPromises.delete(track.id);
      });

      inFlightPromises.set(track.id, taskPromise);
      return taskPromise;
    },

    pauseDownload: async (trackId) => {
      await pauseTrackDownload(trackId, get().downloads[trackId], applyRecord);
    },

    resumeDownload: async (track) => {
      const rec = get().downloads[track.id];
      const settings = useSettingsStore.getState().settings;
      if (!rec) {
        await get().downloadTrack(track);
        return;
      }
      await resumeTrackDownload(track, settings, rec, get().downloads, applyRecord);
    },

    deleteDownload: async (trackId) => {
      const rec = get().downloads[trackId];
      await removeTrackDownload(trackId, rec);
      useLibraryStore.getState().clearTrackDownloadAssets([trackId]);
      set((state) => {
        const next = { ...state.downloads };
        delete next[trackId];
        return {
          downloads: next,
          totalBytesUsed: getDownloadedStorageBytes(next),
        };
      });
    },

    clearAllDownloads: async () => {
      const entries = Object.entries(get().downloads);
      const clearedIds = entries.map(([id]) => id);
      for (const [trackId, rec] of entries) {
        await removeTrackDownload(trackId, rec);
      }
      useLibraryStore.getState().clearTrackDownloadAssets(clearedIds);
      set({ downloads: {}, totalBytesUsed: 0 });
    },
  };
});
