import appConfig from '../../../app.json';
import type {
  AppUpdateMetadata,
  OtaApplyResult,
  OtaCheckResult,
  OtaOperationOptions,
} from '@/services/updates/appUpdateService';

export type { OtaUpdateStatus } from '@/services/updates/appUpdateService';

export function getAppUpdateMetadata(): AppUpdateMetadata {
  if (typeof window !== 'undefined' && window.electronAPI?.updates?.getMetadataSync) {
    try {
      return window.electronAPI.updates.getMetadataSync();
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
    return window.electronAPI.updates.check();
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
    return window.electronAPI.updates.downloadAndApply(options?.reloadImmediately ?? true);
  }

  return {
    status: 'disabled',
    applied: false,
    updateId: null,
    message: 'Direct OTA updates are available in the installed Musify Desktop & Mobile apps.',
  };
}
