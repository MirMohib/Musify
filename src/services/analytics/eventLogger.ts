/**
 * Anonymous, aggregated usage events for the admin dashboard:
 * plays (top songs/artists), searches (top + "not found" searches), source health
 * (stream / search success vs failure) and crash reports.
 *
 * Privacy: events carry NO user id, email or device id. They are batched and sent
 * to the `log_musify_events` RPC, which only stores daily totals. Local device files
 * are never reported. Nothing is sent in Offline-only mode.
 *
 * Pure JS, so it ships via OTA.
 */

import { AppState, Platform } from 'react-native';

import { isSupabaseConfigured, supabaseFetch } from '@/services/auth/supabaseAuthService';
import { getAppUpdateMetadata } from '@/services/updates/appUpdateService';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { MusicSourceId, Track } from '@/types/music';

export type HealthMetric = 'stream_ok' | 'stream_fail' | 'search_ok' | 'search_fail';

type AnalyticsEvent =
  | { type: 'play'; key: string; title: string; artist: string; source: string }
  | { type: 'search'; query: string; results: number }
  | { type: 'health'; source: string; metric: HealthMetric }
  | {
      type: 'error';
      message: string;
      stack: string;
      kind: string;
      platform: string;
      appVersion: string;
      otaUpdateId: string | null;
    };

const MAX_QUEUE = 120;
const MAX_BATCH = 50;
const FLUSH_DELAY_MS = 30 * 1000;
const FLUSH_THRESHOLD = 20;
const SEARCH_SETTLE_MS = 2500;
const MAX_ERRORS_PER_SESSION = 25;
const ERROR_DEDUPE_MS = 60 * 1000;

const queue: AnalyticsEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing: Promise<void> | null = null;
let pendingSearch: { query: string; results: number } | null = null;
let searchTimer: ReturnType<typeof setTimeout> | null = null;
let errorsThisSession = 0;
const recentErrors = new Map<string, number>();

function isDevBuild(): boolean {
  return (
    typeof __DEV__ !== 'undefined' &&
    Boolean(__DEV__) &&
    process.env.EXPO_PUBLIC_ANALYTICS_IN_DEV !== '1'
  );
}

function canSend(): boolean {
  if (isDevBuild()) return false;
  if (!isSupabaseConfigured()) return false;
  return !useSettingsStore.getState().settings?.offlineOnly;
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushAnalytics().catch(() => {});
  }, FLUSH_DELAY_MS);
}

function enqueue(event: AnalyticsEvent): void {
  if (!canSend()) return;
  queue.push(event);
  if (queue.length > MAX_QUEUE) {
    queue.splice(0, queue.length - MAX_QUEUE);
  }
  if (queue.length >= FLUSH_THRESHOLD) {
    flushAnalytics().catch(() => {});
  } else {
    scheduleFlush();
  }
}

/** Sends queued events now (also called when the app goes to the background). */
export async function flushAnalytics(): Promise<void> {
  if (flushing) return flushing;
  if (searchTimer && pendingSearch) {
    clearTimeout(searchTimer);
    searchTimer = null;
    const settled = pendingSearch;
    pendingSearch = null;
    enqueue({ type: 'search', query: settled.query, results: settled.results });
  }
  if (queue.length === 0 || !canSend()) return;

  const batch = queue.splice(0, MAX_BATCH);
  flushing = (async () => {
    try {
      const res = await supabaseFetch('/rest/v1/rpc/log_musify_events', {
        method: 'POST',
        body: { p_events: batch },
      });
      if (!res.ok && res.status >= 500 && queue.length + batch.length <= MAX_QUEUE) {
        queue.unshift(...batch);
      }
    } catch {
      // Network issue: keep the batch for the next attempt (bounded).
      if (queue.length + batch.length <= MAX_QUEUE) queue.unshift(...batch);
    } finally {
      flushing = null;
      if (queue.length > 0) scheduleFlush();
    }
  })();
  return flushing;
}

function isRemoteSource(sourceId: MusicSourceId | string | undefined): boolean {
  return Boolean(sourceId) && sourceId !== 'local' && sourceId !== 'seeded';
}

export function logPlay(track: Track): void {
  if (!isRemoteSource(track.sourceId)) return;
  enqueue({
    type: 'play',
    key: String(track.id).slice(0, 200),
    title: String(track.title || '').slice(0, 200),
    artist: String(track.artist || '').slice(0, 200),
    source: track.sourceId,
  });
}

/**
 * Records a finished search. Called on every debounced result; only the query the user
 * settles on (no change for ~2.5s) is reported, so "i", "is", "ish" are not logged.
 */
export function logSearch(query: string, results: number): void {
  const clean = query.trim().replace(/\s+/g, ' ');
  if (clean.length < 2) return;
  pendingSearch = { query: clean.slice(0, 100), results: Math.max(0, Math.floor(results)) };
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    searchTimer = null;
    const settled = pendingSearch;
    pendingSearch = null;
    if (settled) enqueue({ type: 'search', query: settled.query, results: settled.results });
  }, SEARCH_SETTLE_MS);
}

export function logHealth(sourceId: MusicSourceId | string, metric: HealthMetric): void {
  if (!isRemoteSource(sourceId)) return;
  enqueue({ type: 'health', source: String(sourceId).slice(0, 32), metric });
}

function resolvePlatformLabel(): string {
  if (Platform.OS !== 'web') return Platform.OS;
  const electron = (globalThis as { electronAPI?: { isElectron?: boolean; platform?: string } })
    .electronAPI;
  if (electron?.isElectron) {
    if (electron.platform === 'win32') return 'windows';
    if (electron.platform === 'darwin') return 'macos';
    if (electron.platform === 'linux') return 'linux';
    return 'desktop';
  }
  return 'web';
}

export function logError(error: unknown, kind = 'js', extraStack?: string): void {
  try {
    if (errorsThisSession >= MAX_ERRORS_PER_SESSION) return;
    const err = error instanceof Error ? error : null;
    const message = (err?.message || (typeof error === 'string' ? error : String(error)) || 'Unknown error')
      .trim()
      .slice(0, 500);
    if (!message) return;
    const stack = `${err?.stack || ''}${extraStack ? `\n${extraStack}` : ''}`.slice(0, 4000);

    const dedupeKey = `${message}|${stack.slice(0, 200)}`;
    const lastAt = recentErrors.get(dedupeKey);
    if (lastAt && Date.now() - lastAt < ERROR_DEDUPE_MS) return;
    recentErrors.set(dedupeKey, Date.now());
    if (recentErrors.size > 50) {
      const oldest = recentErrors.keys().next().value;
      if (oldest !== undefined) recentErrors.delete(oldest);
    }

    errorsThisSession += 1;
    const meta = getAppUpdateMetadata();
    enqueue({
      type: 'error',
      message,
      stack,
      kind: kind.slice(0, 32),
      platform: resolvePlatformLabel(),
      appVersion: meta.appVersion || '1.0.0',
      otaUpdateId: meta.shortUpdateId ?? (meta.isEmbeddedLaunch ? 'embedded' : null),
    });
  } catch {
    // Never let crash reporting itself crash the app.
  }
}

let handlersInstalled = false;

/** Hooks uncaught JS errors and unhandled promise rejections (native + web/desktop). */
export function installGlobalErrorHandlers(): void {
  if (handlersInstalled) return;
  handlersInstalled = true;

  const g = globalThis as {
    ErrorUtils?: {
      getGlobalHandler?: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
      setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
    };
  };
  if (g.ErrorUtils?.getGlobalHandler && g.ErrorUtils.setGlobalHandler) {
    const previous = g.ErrorUtils.getGlobalHandler();
    g.ErrorUtils.setGlobalHandler((error, isFatal) => {
      logError(error, isFatal ? 'fatal' : 'js');
      if (isFatal) flushAnalytics().catch(() => {});
      previous?.(error, isFatal);
    });
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('error', (event: ErrorEvent) => {
      logError(event.error ?? event.message, 'js');
    });
    window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
      logError(event.reason, 'promise');
    });
  }
}

/** Flushes events when the app goes to the background. Returns a stop function. */
export function startAnalyticsLoop(): () => void {
  const sub = AppState.addEventListener('change', (next) => {
    if (next === 'background' || next === 'inactive') {
      flushAnalytics().catch(() => {});
    }
  });
  return () => {
    sub.remove();
  };
}

/** Test helper. */
export function __resetAnalyticsForTests(): void {
  queue.length = 0;
  if (flushTimer) clearTimeout(flushTimer);
  if (searchTimer) clearTimeout(searchTimer);
  flushTimer = null;
  searchTimer = null;
  flushing = null;
  pendingSearch = null;
  errorsThisSession = 0;
  recentErrors.clear();
}

export function __getQueuedAnalyticsForTests(): readonly AnalyticsEvent[] {
  return queue;
}
