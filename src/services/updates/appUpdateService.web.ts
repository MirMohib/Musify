import appConfig from '../../../app.json';
import type {
  AppUpdateMetadata,
  OtaApplyResult,
  OtaCheckResult,
  OtaOperationOptions,
} from '@/services/updates/appUpdateService';

export type { OtaUpdateStatus } from '@/services/updates/appUpdateService';

const APPLIED_DESKTOP_OTA_KEY = 'musify:desktop_applied_ota_id';

function readAppliedDesktopOtaId(): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(APPLIED_DESKTOP_OTA_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function writeAppliedDesktopOtaId(updateId: string | null): void {
  if (!updateId) return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(APPLIED_DESKTOP_OTA_KEY, updateId);
    }
  } catch {
    // Ignore storage access errors
  }
}

function isRemoteOlderOrSame(
  currentCreatedAt: string | null,
  remoteCreatedAt: string | null
): boolean {
  if (!currentCreatedAt || !remoteCreatedAt) return false;
  const curMs = Date.parse(currentCreatedAt);
  const remMs = Date.parse(remoteCreatedAt);
  if (!Number.isFinite(curMs) || !Number.isFinite(remMs)) return false;
  return remMs <= curMs;
}

export function getAppUpdateMetadata(): AppUpdateMetadata {
  if (typeof window !== 'undefined' && window.electronAPI?.updates?.getMetadataSync) {
    try {
      const meta = window.electronAPI.updates.getMetadataSync();
      const appliedId = readAppliedDesktopOtaId();
      if (!meta.updateId && appliedId) {
        return {
          ...meta,
          updateId: appliedId,
          shortUpdateId: appliedId.slice(0, 8),
        };
      }
      return meta;
    } catch {
      // Fall through to default metadata
    }
  }

  const fallbackVersion =
    typeof window !== 'undefined' && window.electronAPI?.appVersion
      ? window.electronAPI.appVersion
      : appConfig?.expo?.version ?? '1.0.0';

  return {
    appVersion: fallbackVersion,
    enabled: false,
    channel: typeof window !== 'undefined' && window.electronAPI?.isElectron ? 'desktop' : 'web',
    runtimeVersion: fallbackVersion,
    updateId: null,
    shortUpdateId: null,
    createdAt: null,
    isEmbeddedLaunch: true,
  };
}

export async function checkForOtaUpdate(
  _options?: OtaOperationOptions
): Promise<OtaCheckResult> {
  if (typeof window !== 'undefined' && window.electronAPI?.updates?.check) {
    const currentMeta = getAppUpdateMetadata();
    const res = await window.electronAPI.updates.check();

    if (res.status === 'available') {
      const appliedId = readAppliedDesktopOtaId();
      const alreadyOnThisId =
        Boolean(res.updateId) &&
        (res.updateId === currentMeta.updateId || res.updateId === appliedId);
      const olderThanCurrent = isRemoteOlderOrSame(
        currentMeta.createdAt,
        res.createdAt
      );

      if (alreadyOnThisId || olderThanCurrent) {
        return {
          status: 'up-to-date',
          isUpdateAvailable: false,
          isRollback: false,
          updateId: currentMeta.updateId ?? appliedId ?? res.updateId,
          createdAt: currentMeta.createdAt ?? res.createdAt,
          message: 'Musify Desktop is up to date.',
        };
      }
    }

    return res;
  }

  return {
    status: 'disabled',
    isUpdateAvailable: false,
    isRollback: false,
    updateId: null,
    createdAt: null,
    message: 'Direct OTA updates are available in the installed Musify Desktop & Mobile apps.',
  };
}

export async function downloadAndApplyOtaUpdate(
  options?: OtaOperationOptions
): Promise<OtaApplyResult> {
  if (typeof window !== 'undefined' && window.electronAPI?.updates?.downloadAndApply) {
    const shouldReload = options?.reloadImmediately ?? true;
    // Stage first without immediate main-process reload so localStorage flushes cleanly
    const res = await window.electronAPI.updates.downloadAndApply(false);
    if (res.applied) {
      writeAppliedDesktopOtaId(res.updateId);
      if (shouldReload && typeof window.location?.reload === 'function') {
        setTimeout(() => {
          window.location.reload();
        }, 200);
      }
    }
    return res;
  }

  return {
    status: 'disabled',
    applied: false,
    updateId: null,
    message: 'Direct OTA updates are available in the installed Musify Desktop & Mobile apps.',
  };
}
