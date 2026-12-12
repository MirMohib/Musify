import type { MusicSourceProvider } from '@/services/sources/types';
import { getRemoteConfig } from '@/store/useRemoteConfigStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { AudioQuality, Track } from '@/types/music';
import { sanitizeCustomApiBaseUrl, sanitizeHttpUrl } from '@/utils/security';

const CUSTOM_API_TIMEOUT_MS = 10000;

async function fetchWithTimeout(url: string, timeoutMs = CUSTOM_API_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export interface CustomTrackDto {
  id: string | number;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  durationMs?: number;
  artworkUrl?: string;
  artwork?: string;
  cover?: string;
  streamUrl?: string;
  downloadable?: boolean;
  isDownloadable?: boolean;
  genre?: string;
  year?: number;
}

function normalizeBaseUrl(raw?: string): string {
  return sanitizeCustomApiBaseUrl(raw ?? '') || '';
}

/**
 * The user's own server (Settings) wins; otherwise the default music API set from the
 * admin dashboard (remote config) is used, so users don't have to configure anything.
 */
export function getEffectiveCustomApiUrl(userUrl?: string): string {
  return normalizeBaseUrl(userUrl) || normalizeBaseUrl(getRemoteConfig().musicApiUrl);
}

function resolveCustomHttpUrl(rawUrl?: string, cleanBase?: string): string | undefined {
  if (!rawUrl) return undefined;
  const direct = sanitizeHttpUrl(rawUrl);
  if (direct) return direct;
  if (cleanBase && rawUrl.startsWith('/')) {
    return sanitizeHttpUrl(`${cleanBase}${rawUrl}`);
  }
  return undefined;
}

export function mapCustomTrack(
  item: CustomTrackDto,
  baseUrl: string,
  allowDownloads: boolean
): Track {
  const idStr = String(item.id);
  const cleanBase = normalizeBaseUrl(baseUrl);
  const resolvedStream =
    resolveCustomHttpUrl(item.streamUrl, cleanBase) ||
    (cleanBase ? sanitizeHttpUrl(`${cleanBase}/stream/${encodeURIComponent(idStr)}`) : undefined);

  const durationMs =
    typeof item.durationMs === 'number' && item.durationMs > 0
      ? item.durationMs
      : typeof item.duration === 'number' && item.duration > 0
        ? Math.round(item.duration * 1000)
        : 0;

  const explicitFlag = item.isDownloadable ?? item.downloadable;
  const isDownloadable = Boolean(
    allowDownloads && (explicitFlag === undefined ? true : explicitFlag) && resolvedStream
  );

  const artistName = item.artist?.trim() || 'Custom Server Artist';
  const albumName = item.album?.trim() || 'Custom Server';

  return {
    id: `custom:${idStr}`,
    sourceId: 'custom',
    sourceTrackId: idStr,
    title: item.title?.trim() || 'Untitled Track',
    artist: artistName,
    artistId: `custom_artist:${encodeURIComponent(artistName)}`,
    album: albumName,
    albumId: `custom_album:${encodeURIComponent(albumName)}`,
    year: item.year,
    durationMs,
    artworkUrl: resolveCustomHttpUrl(item.artworkUrl || item.artwork || item.cover, cleanBase),
    streamUrl: resolvedStream,
    isDownloadable,
    license: 'Custom Audio Endpoint',
    genre: item.genre,
  };
}

function extractItems(payload: unknown): CustomTrackDto[] {
  if (Array.isArray(payload)) return payload as CustomTrackDto[];
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.results)) return obj.results as CustomTrackDto[];
    if (Array.isArray(obj.tracks)) return obj.tracks as CustomTrackDto[];
    if (Array.isArray(obj.data)) return obj.data as CustomTrackDto[];
  }
  return [];
}

export const customApiSourceProvider: MusicSourceProvider = {
  id: 'custom',
  label: 'Custom Server',
  supportsDownload: true,

  isConfigured() {
    return getEffectiveCustomApiUrl(useSettingsStore.getState().settings.customApiUrl).length > 0;
  },

  async search(query: string, limit = 15): Promise<Track[]> {
    const settings = useSettingsStore.getState().settings;
    const baseUrl = getEffectiveCustomApiUrl(settings.customApiUrl);
    const q = query.trim();
    if (!baseUrl || !q) return [];

    const url = `${baseUrl}/search?q=${encodeURIComponent(q)}&limit=${limit}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      throw new Error(`Custom server search failed (${res.status})`);
    }
    const json: unknown = await res.json();
    return extractItems(json)
      .slice(0, limit)
      .map((item) => mapCustomTrack(item, baseUrl, settings.customApiDownloadable));
  },

  async getTrending(limit = 12): Promise<Track[]> {
    const settings = useSettingsStore.getState().settings;
    const baseUrl = getEffectiveCustomApiUrl(settings.customApiUrl);
    if (!baseUrl) return [];

    try {
      const res = await fetchWithTimeout(`${baseUrl}/trending?limit=${limit}`);
      if (!res.ok) return [];
      const json: unknown = await res.json();
      return extractItems(json)
        .slice(0, limit)
        .map((item) => mapCustomTrack(item, baseUrl, settings.customApiDownloadable));
    } catch {
      return [];
    }
  },

  async getTrack(sourceTrackId: string): Promise<Track | null> {
    const settings = useSettingsStore.getState().settings;
    const baseUrl = getEffectiveCustomApiUrl(settings.customApiUrl);
    if (!baseUrl) return null;

    const res = await fetchWithTimeout(`${baseUrl}/tracks/${encodeURIComponent(sourceTrackId)}`);
    if (!res.ok) return null;
    const item = (await res.json()) as CustomTrackDto;
    return item?.id !== undefined
      ? mapCustomTrack(item, baseUrl, settings.customApiDownloadable)
      : null;
  },

  async getStreamUrl(track: Track, quality?: AudioQuality): Promise<string | null> {
    const baseUrl = getEffectiveCustomApiUrl(useSettingsStore.getState().settings.customApiUrl);
    const rawUrl =
      resolveCustomHttpUrl(track.streamUrl, baseUrl) ||
      (baseUrl ? sanitizeHttpUrl(`${baseUrl}/stream/${encodeURIComponent(track.sourceTrackId)}`) : undefined) ||
      null;
    if (!rawUrl) return null;
    if (!quality || (quality !== 'low' && quality !== 'normal')) return rawUrl;

    try {
      const parsed = new URL(rawUrl);
      if (parsed.pathname.includes('/stream/js_') || parsed.pathname.includes('/stream/')) {
        parsed.searchParams.set('quality', quality);
      }
      return parsed.toString();
    } catch {
      return rawUrl;
    }
  },

  isDownloadable(track: Track): boolean {
    const settings = useSettingsStore.getState().settings;
    return Boolean(settings.customApiDownloadable && track.isDownloadable);
  },
};