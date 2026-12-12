/**
 * Remote app config, controlled from the Musify admin dashboard.
 * Pure JS (fetch + KV cache), so it ships via OTA with no new APK / IPA / EXE.
 *
 * Read on launch (cached copy first, then a fresh copy from Supabase) and again when the
 * app returns to the foreground. If Supabase is unreachable the last cached config is used,
 * and if there is none the safe defaults below apply (everything on, no banners).
 */

import { create } from 'zustand';

import { isSupabaseConfigured, supabaseFetch } from '@/services/auth/supabaseAuthService';
import { getKvJson, setKvJson } from '@/services/storage/database';
import type { MusicSourceId } from '@/types/music';
import {
  isPlainObject,
  sanitizeCustomApiBaseUrl,
  sanitizeHttpUrl,
  sanitizeText,
} from '@/utils/security';

export type AnnouncementLevel = 'info' | 'success' | 'warning';
export type FeaturedSource = 'all' | 'custom' | 'audius' | 'hearthis' | 'archive' | 'jamendo';

export interface RemoteAppConfig {
  announcement: {
    enabled: boolean;
    id: string;
    title: string;
    message: string;
    level: AnnouncementLevel;
    linkUrl: string | null;
    linkLabel: string;
  };
  maintenance: {
    enabled: boolean;
    message: string;
  };
  /** Default music API used when the user hasn't set their own server in Settings. */
  musicApiUrl: string;
  disabledSources: MusicSourceId[];
  downloadsEnabled: boolean;
  featured: {
    enabled: boolean;
    title: string;
    query: string;
    source: FeaturedSource;
  };
  /** When true, an available OTA update is downloaded and applied automatically. */
  forceUpdate: boolean;
  updatedAt: string | null;
}

export const DEFAULT_REMOTE_CONFIG: RemoteAppConfig = {
  announcement: {
    enabled: false,
    id: '',
    title: '',
    message: '',
    level: 'info',
    linkUrl: null,
    linkLabel: 'Open',
  },
  maintenance: { enabled: false, message: '' },
  musicApiUrl: '',
  disabledSources: [],
  downloadsEnabled: true,
  featured: { enabled: false, title: 'Featured', query: '', source: 'all' },
  forceUpdate: false,
  updatedAt: null,
};

const TOGGLEABLE_SOURCES = new Set<MusicSourceId>(['audius', 'jamendo', 'archive', 'hearthis', 'custom']);
const FEATURED_SOURCES = new Set<FeaturedSource>(['all', 'custom', 'audius', 'hearthis', 'archive', 'jamendo']);
const LEVELS = new Set<AnnouncementLevel>(['info', 'success', 'warning']);

const CONFIG_CACHE_KEY = 'musify_remote_config_v1';
const DISMISSED_KEY = 'musify_remote_announcement_dismissed_v1';
const REFRESH_COOLDOWN_MS = 5 * 60 * 1000;

function bool(raw: unknown, fallback: boolean): boolean {
  return typeof raw === 'boolean' ? raw : fallback;
}

/** Validates everything coming from the server so a bad config can never break the app. */
export function sanitizeRemoteConfig(raw: unknown): RemoteAppConfig {
  const d = DEFAULT_REMOTE_CONFIG;
  if (!isPlainObject(raw)) return d;

  const ann = isPlainObject(raw.announcement) ? raw.announcement : {};
  const maint = isPlainObject(raw.maintenance) ? raw.maintenance : {};
  const feat = isPlainObject(raw.featured) ? raw.featured : {};

  const level = typeof ann.level === 'string' && LEVELS.has(ann.level as AnnouncementLevel)
    ? (ann.level as AnnouncementLevel)
    : 'info';
  const featuredSource =
    typeof feat.source === 'string' && FEATURED_SOURCES.has(feat.source as FeaturedSource)
      ? (feat.source as FeaturedSource)
      : 'all';

  const apiUrl = sanitizeCustomApiBaseUrl(raw.musicApiUrl);
  const disabled = Array.isArray(raw.disabledSources)
    ? raw.disabledSources.filter(
        (s): s is MusicSourceId => typeof s === 'string' && TOGGLEABLE_SOURCES.has(s as MusicSourceId)
      )
    : [];

  const message = sanitizeText(ann.message, 400, { multiline: true });
  const title = sanitizeText(ann.title, 80);

  return {
    announcement: {
      enabled: bool(ann.enabled, false) && Boolean(message || title),
      id: sanitizeText(ann.id, 64) || `${title}|${message}`.slice(0, 64),
      title,
      message,
      level,
      linkUrl: sanitizeHttpUrl(ann.linkUrl, { httpsOnly: true }) ?? null,
      linkLabel: sanitizeText(ann.linkLabel, 24) || 'Open',
    },
    maintenance: {
      enabled: bool(maint.enabled, false),
      message:
        sanitizeText(maint.message, 300, { multiline: true }) ||
        'Musify servers are under maintenance. Downloaded and local music still works.',
    },
    musicApiUrl: apiUrl && apiUrl.startsWith('https://') ? apiUrl : '',
    disabledSources: Array.from(new Set(disabled)),
    downloadsEnabled: bool(raw.downloadsEnabled, true),
    featured: {
      enabled: bool(feat.enabled, false) && sanitizeText(feat.query, 100).length > 0,
      title: sanitizeText(feat.title, 60) || 'Featured',
      query: sanitizeText(feat.query, 100),
      source: featuredSource,
    },
    forceUpdate: bool(raw.forceUpdate, false),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 40) : null,
  };
}

interface RemoteConfigState {
  config: RemoteAppConfig;
  isHydrated: boolean;
  lastFetchedAt: number | null;
  dismissedAnnouncementId: string | null;
  hydrate: () => Promise<void>;
  refresh: (options?: { force?: boolean }) => Promise<RemoteAppConfig>;
  dismissAnnouncement: () => Promise<void>;
}

let inflightRefresh: Promise<RemoteAppConfig> | null = null;

export const useRemoteConfigStore = create<RemoteConfigState>((set, get) => ({
  config: DEFAULT_REMOTE_CONFIG,
  isHydrated: false,
  lastFetchedAt: null,
  dismissedAnnouncementId: null,

  hydrate: async () => {
    try {
      const [cached, dismissed] = await Promise.all([
        getKvJson<unknown>(CONFIG_CACHE_KEY),
        getKvJson<string>(DISMISSED_KEY),
      ]);
      set({
        config: cached ? sanitizeRemoteConfig(cached) : DEFAULT_REMOTE_CONFIG,
        dismissedAnnouncementId: typeof dismissed === 'string' ? dismissed : null,
        isHydrated: true,
      });
    } catch {
      set({ isHydrated: true });
    }
  },

  refresh: async (options) => {
    const { lastFetchedAt, config } = get();
    if (!isSupabaseConfigured()) return config;
    if (
      !options?.force &&
      lastFetchedAt &&
      Date.now() - lastFetchedAt < REFRESH_COOLDOWN_MS
    ) {
      return config;
    }
    if (inflightRefresh) return inflightRefresh;

    inflightRefresh = (async () => {
      try {
        const res = await supabaseFetch('/rest/v1/rpc/get_musify_app_config', {
          method: 'POST',
          body: {},
        });
        if (!res.ok) return get().config;
        const raw: unknown = await res.json();
        const next = sanitizeRemoteConfig(raw);
        set({ config: next, lastFetchedAt: Date.now() });
        setKvJson(CONFIG_CACHE_KEY, raw).catch(() => {});
        return next;
      } catch {
        return get().config;
      } finally {
        inflightRefresh = null;
      }
    })();
    return inflightRefresh;
  },

  dismissAnnouncement: async () => {
    const id = get().config.announcement.id;
    set({ dismissedAnnouncementId: id });
    await setKvJson(DISMISSED_KEY, id).catch(() => {});
  },
}));

/** Non-hook helpers for services. */
export function getRemoteConfig(): RemoteAppConfig {
  return useRemoteConfigStore.getState().config;
}

export function isSourceEnabledRemotely(sourceId: MusicSourceId): boolean {
  if (sourceId === 'local' || sourceId === 'seeded') return true;
  return !getRemoteConfig().disabledSources.includes(sourceId);
}

export function areDownloadsEnabledRemotely(): boolean {
  return getRemoteConfig().downloadsEnabled;
}
