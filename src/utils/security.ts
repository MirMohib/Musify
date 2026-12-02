import type {
  AppSettings,
  AudioQuality,
  MusicSourceId,
  Playlist,
  ThemeMode,
  Track,
  UserProfile,
} from '@/types/music';
import { normalizeHex } from '@/utils/colorUtils';

const VALID_QUALITIES = new Set<AudioQuality>(['low', 'normal', 'high', 'lossless']);
const VALID_THEMES = new Set<ThemeMode>(['dark', 'amoled', 'light']);
const VALID_PORTABLE_SOURCES = new Set<MusicSourceId>([
  'audius',
  'jamendo',
  'archive',
  'hearthis',
  'custom',
]);

const CONTROL_CHARS_SINGLELINE = /[\u0000-\u001F\u007F]/g;
const CONTROL_CHARS_MULTILINE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=\s]+$/i;
const SAFE_LOCAL_SCHEME_RE = /^(?:file|content|asset|ph|ph-upload|musify-local|blob):/i;

export const MAX_BACKUP_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_BACKUP_TRACKS = 10000;
export const MAX_BACKUP_PLAYLISTS = 500;
export const MAX_ARTWORK_BLOB_BYTES = 6 * 1024 * 1024;

/** Strips control characters, trims whitespace, and bounds string length. */
export function sanitizeText(
  raw: unknown,
  maxLength = 300,
  options?: { fallback?: string; multiline?: boolean }
): string {
  if (typeof raw !== 'string') {
    return options?.fallback ?? '';
  }
  const cleaned = raw
    .replace(options?.multiline ? CONTROL_CHARS_MULTILINE : CONTROL_CHARS_SINGLELINE, '')
    .trim();
  if (!cleaned) {
    return options?.fallback ?? '';
  }
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trim() : cleaned;
}

/**
 * Validates and normalizes remote HTTP(S) URLs.
 * Rejects `javascript:`, `data:`, `file:`, `vbscript:`, control chars, and embedded credentials.
 */
export function sanitizeHttpUrl(
  raw: unknown,
  options?: { httpsOnly?: boolean; maxLength?: number }
): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const maxLen = options?.maxLength ?? 2048;
  if (!trimmed || trimmed.length > maxLen || CONTROL_CHARS_SINGLELINE.test(trimmed)) {
    return undefined;
  }

  try {
    const parsed = new URL(trimmed);
    if (options?.httpsOnly) {
      if (parsed.protocol !== 'https:') return undefined;
    } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    if (parsed.username || parsed.password) {
      return undefined;
    }
    if (!parsed.hostname) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

/**
 * Validates a Custom Audio Server base URL (`http://` or `https://`),
 * stripping trailing slashes, query strings, fragments, and rejecting credentials.
 */
export function sanitizeCustomApiBaseUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 512 || CONTROL_CHARS_SINGLELINE.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.username || parsed.password || !parsed.hostname) {
      return null;
    }
    if (parsed.search || parsed.hash) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

/**
 * Validates media/image URIs for playback or artwork rendering.
 * Blocks `javascript:`, `vbscript:`, `data:text/html`, and `data:image/svg+xml` XSS vectors.
 */
export function sanitizeMediaUri(
  raw: unknown,
  options?: { allowLocal?: boolean; maxLength?: number }
): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const maxLen = options?.maxLength ?? 4096;
  if (!trimmed || CONTROL_CHARS_SINGLELINE.test(trimmed)) return undefined;

  if (options?.allowLocal && trimmed.startsWith('data:')) {
    // Allow base64 raster avatars/artwork up to 4 MB while blocking SVG/HTML data URLs
    if (trimmed.length <= 4 * 1024 * 1024 && SAFE_DATA_IMAGE_RE.test(trimmed)) {
      return trimmed;
    }
    return undefined;
  }

  if (trimmed.length > maxLen) return undefined;

  if (options?.allowLocal && SAFE_LOCAL_SCHEME_RE.test(trimmed)) {
    return trimmed;
  }

  const cleanHttp = sanitizeHttpUrl(trimmed, { maxLength: maxLen });
  if (cleanHttp && options?.allowLocal) {
    return normalizeDesktopLocalAudioUri(cleanHttp);
  }
  return cleanHttp;
}

/**
 * Rewrites Electron's ephemeral localhost audio server port (`http://127.0.0.1:<oldPort>/__local_audio__`)
 * to the active `window.location.origin` port so downloaded/imported Desktop audio works across app restarts.
 */
export function normalizeDesktopLocalAudioUri(uri: string): string {
  if (
    typeof window === 'undefined' ||
    !window.location?.origin?.startsWith('http://127.0.0.1:') ||
    !uri.includes('/__local_audio__')
  ) {
    return uri;
  }
  try {
    const parsed = new URL(uri);
    if (parsed.hostname === '127.0.0.1' && parsed.pathname === '/__local_audio__') {
      return `${window.location.origin}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // Keep original URI if parsing fails
  }
  return uri;
}

/** Checks whether a value is a non-null plain object (not an Array). */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Parses untrusted JSON safely with a byte-size ceiling and prototype-pollution key stripping.
 */
export function safeJsonParse<T = unknown>(rawText: string, maxBytes = MAX_BACKUP_FILE_BYTES): T {
  if (typeof rawText !== 'string') {
    throw new Error('Selected file is not valid JSON.');
  }
  if (rawText.length > maxBytes) {
    throw new Error('File exceeds maximum allowed size (15 MB).');
  }
  try {
    return JSON.parse(rawText, (key, value) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return undefined;
      }
      return value;
    }) as T;
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }
}

/** Whitelists and validates untrusted partial `AppSettings`. */
export function sanitizeAppSettings(raw: unknown): Partial<AppSettings> {
  if (!isPlainObject(raw)) return {};
  const out: Partial<AppSettings> = {};

  if (typeof raw.audioQuality === 'string' && VALID_QUALITIES.has(raw.audioQuality as AudioQuality)) {
    out.audioQuality = raw.audioQuality as AudioQuality;
  }
  if (
    typeof raw.downloadQuality === 'string' &&
    VALID_QUALITIES.has(raw.downloadQuality as AudioQuality)
  ) {
    out.downloadQuality = raw.downloadQuality as AudioQuality;
  }
  if (typeof raw.maxDownloadStorageMb === 'number' && Number.isFinite(raw.maxDownloadStorageMb)) {
    out.maxDownloadStorageMb = Math.max(128, Math.min(65536, Math.round(raw.maxDownloadStorageMb)));
  }
  if (raw.downloadLocation === 'documents' || raw.downloadLocation === 'cache') {
    out.downloadLocation = raw.downloadLocation;
  }
  if (typeof raw.offlineOnly === 'boolean') {
    out.offlineOnly = raw.offlineOnly;
  }
  if (typeof raw.themeMode === 'string' && VALID_THEMES.has(raw.themeMode as ThemeMode)) {
    out.themeMode = raw.themeMode as ThemeMode;
  }
  if (typeof raw.explicitContent === 'boolean') {
    out.explicitContent = raw.explicitContent;
  }
  if (typeof raw.dataSaver === 'boolean') {
    out.dataSaver = raw.dataSaver;
  }
  if (typeof raw.customApiUrl === 'string') {
    const cleanCustom = sanitizeCustomApiBaseUrl(raw.customApiUrl);
    if (cleanCustom !== null) {
      out.customApiUrl = cleanCustom;
    }
  }
  if (typeof raw.customApiDownloadable === 'boolean') {
    out.customApiDownloadable = raw.customApiDownloadable;
  }
  if (typeof raw.autoplaySimilar === 'boolean') {
    out.autoplaySimilar = raw.autoplaySimilar;
  }

  return out;
}

/** Whitelists and validates untrusted partial `UserProfile`. */
export function sanitizeUserProfile(
  raw: unknown,
  options?: { allowLocalAvatar?: boolean }
): Partial<UserProfile> {
  if (!isPlainObject(raw)) return {};
  const out: Partial<UserProfile> = {};

  if (typeof raw.name === 'string') {
    const cleanName = sanitizeText(raw.name, 80);
    if (cleanName) out.name = cleanName;
  }
  if (typeof raw.email === 'string') {
    out.email = sanitizeText(raw.email, 160);
  }
  if (options?.allowLocalAvatar) {
    if (raw.avatarUri === undefined) {
      if ('avatarUri' in raw) out.avatarUri = undefined;
    } else if (typeof raw.avatarUri === 'string') {
      const safeAvatar = sanitizeMediaUri(raw.avatarUri, { allowLocal: true });
      if (safeAvatar) out.avatarUri = safeAvatar;
    }
  }
  if (typeof raw.playlistsCount === 'number' && Number.isFinite(raw.playlistsCount)) {
    out.playlistsCount = Math.max(0, Math.min(100000, Math.floor(raw.playlistsCount)));
  }
  if (typeof raw.followersCount === 'number' && Number.isFinite(raw.followersCount)) {
    out.followersCount = Math.max(0, Math.min(1000000, Math.floor(raw.followersCount)));
  }
  if (typeof raw.followingCount === 'number' && Number.isFinite(raw.followingCount)) {
    out.followingCount = Math.max(0, Math.min(1000000, Math.floor(raw.followingCount)));
  }
  if (Array.isArray(raw.favoriteArtists)) {
    out.favoriteArtists = raw.favoriteArtists
      .map((item) => sanitizeText(item, 80))
      .filter(Boolean)
      .slice(0, 50);
  }
  if (Array.isArray(raw.favoritePodcasts)) {
    out.favoritePodcasts = raw.favoritePodcasts
      .map((item) => sanitizeText(item, 80))
      .filter(Boolean)
      .slice(0, 50);
  }
  if (typeof raw.isGuest === 'boolean') {
    out.isGuest = raw.isGuest;
  }
  if (typeof raw.onboarded === 'boolean') {
    out.onboarded = raw.onboarded;
  }

  return out;
}

/** Sanitizes an imported portable `Track` from an untrusted backup JSON file. */
export function sanitizeImportedTrack(raw: unknown): Track | null {
  if (!isPlainObject(raw)) return null;
  const id = sanitizeText(raw.id, 180);
  const title = sanitizeText(raw.title, 240);
  const sourceIdRaw = typeof raw.sourceId === 'string' ? (raw.sourceId as MusicSourceId) : null;
  if (!id || !title || !sourceIdRaw || !VALID_PORTABLE_SOURCES.has(sourceIdRaw)) {
    return null;
  }

  const fallbackSourceTrackId = id.includes(':') ? id.slice(id.indexOf(':') + 1) : id;
  const sourceTrackId = sanitizeText(raw.sourceTrackId, 160) || fallbackSourceTrackId;
  if (!sourceTrackId) return null;

  const artist = sanitizeText(raw.artist, 180, { fallback: 'Unknown Artist' });
  const album = sanitizeText(raw.album, 180) || undefined;
  const artistId = sanitizeText(raw.artistId, 200) || undefined;
  const albumId = sanitizeText(raw.albumId, 200) || undefined;
  const year =
    typeof raw.year === 'number' && Number.isFinite(raw.year) && raw.year >= 1800 && raw.year <= 2200
      ? Math.round(raw.year)
      : undefined;
  const durationMs =
    typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs) && raw.durationMs >= 0
      ? Math.min(24 * 60 * 60 * 1000, Math.round(raw.durationMs))
      : 0;

  return {
    id,
    sourceId: sourceIdRaw,
    sourceTrackId,
    title,
    artist,
    artistId,
    album,
    albumId,
    year,
    durationMs,
    artworkUrl: sanitizeHttpUrl(raw.artworkUrl),
    streamUrl: sanitizeHttpUrl(raw.streamUrl),
    isDownloadable: Boolean(raw.isDownloadable),
    license: sanitizeText(raw.license, 140) || undefined,
    explicit: Boolean(raw.explicit),
    genre: sanitizeText(raw.genre, 80) || undefined,
    dominantColor: typeof raw.dominantColor === 'string' ? normalizeHex(raw.dominantColor) ?? undefined : undefined,
    lyricsPreview: sanitizeText(raw.lyricsPreview, 12000, { multiline: true }) || undefined,
  };
}

/** Sanitizes an imported `Playlist` from an untrusted backup JSON file. */
export function sanitizeImportedPlaylist(raw: unknown): Playlist | null {
  if (!isPlainObject(raw)) return null;
  const id = sanitizeText(raw.id, 120);
  const name = sanitizeText(raw.name, 140);
  if (!id || !name || !Array.isArray(raw.trackIds)) return null;

  const trackIds = raw.trackIds
    .map((tid) => sanitizeText(tid, 180))
    .filter(Boolean)
    .slice(0, 5000);

  const now = Date.now();
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) && raw.createdAt > 0
      ? Math.round(raw.createdAt)
      : now;
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) && raw.updatedAt > 0
      ? Math.round(raw.updatedAt)
      : createdAt;

  return {
    id,
    name,
    description: sanitizeText(raw.description, 400, { multiline: true }) || undefined,
    owner: sanitizeText(raw.owner, 80, { fallback: 'You' }),
    artworkUrl: sanitizeHttpUrl(raw.artworkUrl),
    likesCount:
      typeof raw.likesCount === 'number' && Number.isFinite(raw.likesCount) && raw.likesCount >= 0
        ? Math.floor(raw.likesCount)
        : undefined,
    trackIds,
    createdAt,
    updatedAt,
    isSystem: Boolean(raw.isSystem),
  };
}

/** Evicts oldest entry when a bounded `Map` cache reaches capacity. */
export function setBoundedCache<K, V>(map: Map<K, V>, key: K, value: V, maxSize = 250): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}
