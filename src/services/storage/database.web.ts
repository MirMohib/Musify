/**
 * Web & Electron persistence layer for Musify.
 * Uses Electron disk storage when running in desktop shell, and localStorage in browsers.
 */

import type { AppSettings, DownloadRecord, Playlist, Track, UserProfile } from '@/types/music';
import { isPlainObject } from '@/utils/security';

export interface RecentSearchItem {
  id: string;
  query: string;
  kind: 'query' | 'track' | 'artist' | 'album';
  title: string;
  subtitle?: string;
  artworkUrl?: string;
  searchedAt: number;
}

interface RecentEntry {
  trackId: string;
  playedAt: number;
  playCount: number;
}

interface WebDbSnapshot {
  tracks: Record<string, Track>;
  playlists: Record<string, Playlist>;
  liked: Record<string, number>;
  recentPlays: Record<string, RecentEntry>;
  downloads: Record<string, DownloadRecord>;
  recentSearches: Record<string, RecentSearchItem>;
  kv: Record<string, unknown>;
}

const STORAGE_KEY = 'musify_web_db_v1';

let memoryDb: WebDbSnapshot | null = null;
let loadPromise: Promise<WebDbSnapshot> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let unloadHookRegistered = false;

function registerUnloadFlush(): void {
  if (unloadHookRegistered || typeof window === 'undefined') return;
  unloadHookRegistered = true;
  const flushNow = () => {
    if (!persistTimer || !memoryDb) return;
    clearTimeout(persistTimer);
    persistTimer = null;
    const serialized = JSON.stringify(memoryDb);
    window.electronAPI?.storage?.save(serialized).catch(() => {});
  };
  window.addEventListener('beforeunload', flushNow);
  window.addEventListener('pagehide', flushNow);
}

function asSafeMap<T>(value: unknown): Record<string, T> {
  return isPlainObject(value) ? (value as Record<string, T>) : {};
}

function createEmptyDb(): WebDbSnapshot {
  return {
    tracks: {},
    playlists: {},
    liked: {},
    recentPlays: {},
    downloads: {},
    recentSearches: {},
    kv: {},
  };
}

async function ensureSnapshot(): Promise<WebDbSnapshot> {
  registerUnloadFlush();
  if (memoryDb) return memoryDb;
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        let raw: string | null = null;
        if (typeof window !== 'undefined' && window.electronAPI?.storage) {
          raw = await window.electronAPI.storage.load();
        } else if (typeof localStorage !== 'undefined') {
          raw = localStorage.getItem(STORAGE_KEY);
        }
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<WebDbSnapshot>;
          if (isPlainObject(parsed)) {
            memoryDb = {
              tracks: asSafeMap<Track>(parsed.tracks),
              playlists: asSafeMap<Playlist>(parsed.playlists),
              liked: asSafeMap<number>(parsed.liked),
              recentPlays: asSafeMap<RecentEntry>(parsed.recentPlays),
              downloads: asSafeMap<DownloadRecord>(parsed.downloads),
              recentSearches: asSafeMap<RecentSearchItem>(parsed.recentSearches),
              kv: asSafeMap<unknown>(parsed.kv),
            };
            return memoryDb;
          }
        }
      } catch {
        // Corrupted or unavailable storage resets gracefully
      }
      memoryDb = createEmptyDb();
      return memoryDb;
    })();
  }
  return loadPromise;
}

function schedulePersist(): void {
  if (!memoryDb) return;
  const serialized = JSON.stringify(memoryDb);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // ignore quota error
    }
  }
  if (typeof window !== 'undefined' && window.electronAPI?.storage) {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      window.electronAPI?.storage?.save(serialized).catch(() => {});
    }, 120);
  }
}

export async function getDatabase(): Promise<unknown> {
  return ensureSnapshot();
}

export async function upsertTrack(track: Track): Promise<void> {
  const db = await ensureSnapshot();
  db.tracks[track.id] = { ...db.tracks[track.id], ...track };
  schedulePersist();
}

export async function upsertTracks(tracks: Track[]): Promise<void> {
  if (tracks.length === 0) return;
  const db = await ensureSnapshot();
  for (const track of tracks) {
    db.tracks[track.id] = { ...db.tracks[track.id], ...track };
  }
  schedulePersist();
}

export async function clearTrackDownloadMedia(trackId: string): Promise<void> {
  const db = await ensureSnapshot();
  const track = db.tracks[trackId];
  if (track) {
    db.tracks[trackId] = { ...track, localUri: undefined, localArtworkUri: undefined };
    schedulePersist();
  }
}

export async function getAllStoredTracks(): Promise<Track[]> {
  const db = await ensureSnapshot();
  return Object.values(db.tracks);
}

export async function getLocalTracks(): Promise<Track[]> {
  const db = await ensureSnapshot();
  return Object.values(db.tracks).filter((t) => t.sourceId === 'local');
}

export async function deleteStoredTrack(trackId: string): Promise<void> {
  const db = await ensureSnapshot();
  delete db.tracks[trackId];
  schedulePersist();
}

export async function purgeLegacySeededData(): Promise<void> {
  const db = await ensureSnapshot();
  let changed = false;
  for (const [id, t] of Object.entries(db.tracks)) {
    if (t.sourceId === 'seeded' || t.sourceId === 'radio') {
      delete db.tracks[id];
      changed = true;
    }
  }
  if (changed) schedulePersist();
}

export async function getPlaylists(): Promise<Playlist[]> {
  const db = await ensureSnapshot();
  return Object.values(db.playlists).sort((a, b) => b.createdAt - a.createdAt);
}

export async function savePlaylist(playlist: Playlist): Promise<void> {
  const db = await ensureSnapshot();
  db.playlists[playlist.id] = { ...playlist };
  schedulePersist();
}

export async function removePlaylist(playlistId: string): Promise<void> {
  const db = await ensureSnapshot();
  delete db.playlists[playlistId];
  schedulePersist();
}

export async function getLikedTrackIds(): Promise<string[]> {
  const db = await ensureSnapshot();
  return Object.entries(db.liked)
    .sort(([, a], [, b]) => b - a)
    .map(([id]) => id);
}

export async function setTrackLikedDb(trackId: string, liked: boolean): Promise<void> {
  const db = await ensureSnapshot();
  if (liked) {
    db.liked[trackId] = Date.now();
  } else {
    delete db.liked[trackId];
  }
  schedulePersist();
}

export async function restoreLikedTrackIdsDb(trackIds: string[]): Promise<void> {
  const db = await ensureSnapshot();
  db.liked = {};
  const now = Date.now();
  trackIds.forEach((id, index) => {
    db.liked[id] = now - index * 10;
  });
  schedulePersist();
}

export async function getRecentlyPlayedIds(limit = 30): Promise<string[]> {
  const db = await ensureSnapshot();
  return Object.values(db.recentPlays)
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, limit)
    .map((entry) => entry.trackId);
}

export async function recordRecentlyPlayedDb(trackId: string): Promise<void> {
  const db = await ensureSnapshot();
  const prev = db.recentPlays[trackId];
  db.recentPlays[trackId] = {
    trackId,
    playedAt: Date.now(),
    playCount: (prev?.playCount ?? 0) + 1,
  };
  schedulePersist();
}

export async function getPlayCountsDb(): Promise<Record<string, number>> {
  const db = await ensureSnapshot();
  const out: Record<string, number> = {};
  for (const entry of Object.values(db.recentPlays)) {
    out[entry.trackId] = Math.max(1, entry.playCount || 1);
  }
  return out;
}

export async function getDownloadsDb(): Promise<DownloadRecord[]> {
  const db = await ensureSnapshot();
  return Object.values(db.downloads).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function upsertDownloadDb(record: DownloadRecord): Promise<void> {
  const db = await ensureSnapshot();
  const prev = db.downloads[record.trackId];
  db.downloads[record.trackId] = {
    ...record,
    localArtworkUri: record.localArtworkUri ?? prev?.localArtworkUri,
  };
  schedulePersist();
}

export async function deleteDownloadDb(trackId: string): Promise<void> {
  const db = await ensureSnapshot();
  delete db.downloads[trackId];
  schedulePersist();
}

export async function getRecentSearchesDb(limit = 15): Promise<RecentSearchItem[]> {
  const db = await ensureSnapshot();
  return Object.values(db.recentSearches)
    .sort((a, b) => b.searchedAt - a.searchedAt)
    .slice(0, limit);
}

export async function addRecentSearchDb(item: RecentSearchItem): Promise<void> {
  const db = await ensureSnapshot();
  db.recentSearches[item.id] = { ...item };
  schedulePersist();
}

export async function clearRecentSearchesDb(): Promise<void> {
  const db = await ensureSnapshot();
  db.recentSearches = {};
  schedulePersist();
}

export async function getKvJson<T>(key: string): Promise<T | null> {
  const db = await ensureSnapshot();
  return key in db.kv ? (db.kv[key] as T) : null;
}

export async function setKvJson<T>(key: string, value: T): Promise<void> {
  const db = await ensureSnapshot();
  db.kv[key] = value;
  schedulePersist();
}

export const DEFAULT_SETTINGS: AppSettings = {
  audioQuality: 'high',
  downloadQuality: 'high',
  maxDownloadStorageMb: 2048,
  downloadLocation: 'documents',
  offlineOnly: false,
  themeMode: 'dark',
  explicitContent: true,
  dataSaver: false,
  customApiUrl: '',
  customApiDownloadable: true,
  autoplaySimilar: true,
};

export const DEFAULT_PROFILE: UserProfile = {
  name: 'Listener',
  email: '',
  playlistsCount: 0,
  followersCount: 0,
  followingCount: 0,
  favoriteArtists: [],
  favoritePodcasts: [],
  isGuest: false,
  onboarded: false,
};
