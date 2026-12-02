/**
 * Web & Electron download manager adapter for Musify.
 * Saves offline tracks to disk via Electron IPC when running on desktop,
 * or opens browser download fallback on plain web.
 */

import { getProvider, isTrackDownloadable } from '@/services/sources/sourceRegistry';
import {
  clearTrackDownloadMedia,
  deleteDownloadDb,
  upsertDownloadDb,
  upsertTrack,
} from '@/services/storage/database';
import type { AppSettings, DownloadRecord, Track } from '@/types/music';
import { sanitizeHttpUrl } from '@/utils/security';

type ProgressCallback = (record: DownloadRecord) => void;

export function inferAudioExtensionFromUrlOrMime(url: string, contentType?: string | null): string {
  const mime = (contentType || '').toLowerCase();
  if (mime.includes('mpeg') || mime.includes('mp3')) return '.mp3';
  if (mime.includes('mp4') || mime.includes('aac') || mime.includes('m4a')) return '.m4a';
  if (mime.includes('ogg')) return '.ogg';
  if (mime.includes('flac')) return '.flac';
  if (mime.includes('wav')) return '.wav';
  const match = url.split('?')[0].match(/\.(mp3|m4a|aac|ogg|wav|flac)$/i);
  return match ? match[0].toLowerCase() : '.mp3';
}

export function toSafeNumber(value: unknown): number {
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function getDownloadedStorageBytes(records: Record<string, DownloadRecord>): number {
  let total = 0;
  for (const rec of Object.values(records)) {
    if (rec.status === 'completed') {
      total += toSafeNumber(rec.bytesWritten) || toSafeNumber(rec.totalBytes);
    }
  }
  return total;
}

async function resolveDownloadUrl(track: Track, settings: AppSettings): Promise<string | undefined> {
  const effectiveQuality = settings.dataSaver ? 'low' : settings.downloadQuality;
  const provider = getProvider(track.sourceId);

  if (
    provider &&
    (track.sourceId === 'custom' ||
      track.sourceId === 'jamendo' ||
      track.sourceId === 'audius' ||
      track.sourceId === 'hearthis' ||
      track.sourceId === 'archive')
  ) {
    const resolved = await provider.getStreamUrl(track, effectiveQuality);
    const cleanResolved = sanitizeHttpUrl(resolved);
    if (cleanResolved) return cleanResolved;
  }

  const cleanDirect = sanitizeHttpUrl(track.streamUrl);
  if (cleanDirect) return cleanDirect;
  if (provider) {
    const fallback = await provider.getStreamUrl(track, effectiveQuality);
    return sanitizeHttpUrl(fallback);
  }
  return undefined;
}

export async function startTrackDownload(
  track: Track,
  settings: AppSettings,
  currentDownloads: Record<string, DownloadRecord>,
  onUpdate: ProgressCallback
): Promise<DownloadRecord> {
  if (!isTrackDownloadable(track)) {
    throw new Error(`"${track.title}" cannot be downloaded per source licensing.`);
  }

  const usedMb = getDownloadedStorageBytes(currentDownloads) / (1024 * 1024);
  if (usedMb >= settings.maxDownloadStorageMb) {
    throw new Error(
      `Download storage limit (${settings.maxDownloadStorageMb} MB) reached. Free up space in Downloads or Settings.`
    );
  }

  const downloadUrl = await resolveDownloadUrl(track, settings);
  if (!downloadUrl) {
    throw new Error(`No safe downloadable URL found for "${track.title}".`);
  }

  const now = Date.now();
  const baseRecord: DownloadRecord = {
    trackId: track.id,
    status: 'downloading',
    progress: 0.1,
    bytesWritten: 0,
    totalBytes: 0,
    createdAt: currentDownloads[track.id]?.createdAt ?? now,
    updatedAt: now,
  };
  await upsertDownloadDb(baseRecord);
  onUpdate(baseRecord);

  const ext = inferAudioExtensionFromUrlOrMime(downloadUrl);
  const safeBase = `${track.title}_${track.artist}`.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 64);

  try {
    if (typeof window !== 'undefined' && window.electronAPI?.downloads) {
      const result = await window.electronAPI.downloads.downloadTrackFile(
        downloadUrl,
        `${safeBase}${ext}`,
        track.id
      );
      const done: DownloadRecord = {
        ...baseRecord,
        status: 'completed',
        progress: 1,
        bytesWritten: toSafeNumber(result.bytesWritten),
        totalBytes: toSafeNumber(result.totalBytes) || toSafeNumber(result.bytesWritten),
        localUri: result.localUri,
        error: undefined,
        updatedAt: Date.now(),
      };
      await upsertDownloadDb(done);
      await upsertTrack({ ...track, localUri: result.localUri });
      onUpdate(done);
      return done;
    }

    if (typeof document !== 'undefined') {
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `${safeBase}${ext}`;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    const done: DownloadRecord = {
      ...baseRecord,
      status: 'completed',
      progress: 1,
      bytesWritten: 0,
      totalBytes: 0,
      localUri: downloadUrl,
      error: undefined,
      updatedAt: Date.now(),
    };
    await upsertDownloadDb(done);
    onUpdate(done);
    return done;
  } catch (err) {
    const errored: DownloadRecord = {
      ...baseRecord,
      status: 'error',
      error: err instanceof Error ? err.message : 'Download failed',
      updatedAt: Date.now(),
    };
    await upsertDownloadDb(errored);
    onUpdate(errored);
    throw err;
  }
}

export async function pauseTrackDownload(
  _trackId: string,
  record: DownloadRecord | undefined,
  onUpdate: ProgressCallback
): Promise<void> {
  if (!record) return;
  const paused: DownloadRecord = {
    ...record,
    status: 'paused',
    updatedAt: Date.now(),
  };
  await upsertDownloadDb(paused);
  onUpdate(paused);
}

export async function resumeTrackDownload(
  track: Track,
  settings: AppSettings,
  currentRecord: DownloadRecord,
  currentDownloads: Record<string, DownloadRecord>,
  onUpdate: ProgressCallback
): Promise<void> {
  await startTrackDownload(
    track,
    settings,
    { ...currentDownloads, [track.id]: currentRecord },
    onUpdate
  );
}

export async function removeTrackDownload(
  trackId: string,
  record?: DownloadRecord
): Promise<void> {
  if (
    record?.localUri &&
    typeof window !== 'undefined' &&
    window.electronAPI?.downloads
  ) {
    await window.electronAPI.downloads.removeTrackFile(record.localUri).catch(() => {});
  }
  await clearTrackDownloadMedia(trackId);
  await deleteDownloadDb(trackId);
}
