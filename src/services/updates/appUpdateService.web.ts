import appConfig from '../../../app.json';
import type {
  AppUpdateMetadata,
  OtaApplyResult,
  OtaCheckResult,
  OtaOperationOptions,
} from '@/services/updates/appUpdateService';

export type { OtaUpdateStatus } from '@/services/updates/appUpdateService';

export function getAppUpdateMetadata(): AppUpdateMetadata {
  const desktopVersion =
    typeof window !== 'undefined' && window.electronAPI?.appVersion
      ? window.electronAPI.appVersion
      : appConfig?.expo?.version ?? '1.0.0';

  return {
    appVersion: desktopVersion,
    enabled: false,
    channel: typeof window !== 'undefined' && window.electronAPI?.isElectron ? 'desktop' : 'web',
    runtimeVersion: desktopVersion,
    updateId: null,
    shortUpdateId: null,
    createdAt: null,
    isEmbeddedLaunch: true,
  };
}

export async function checkForOtaUpdate(
  _options?: OtaOperationOptions
): Promise<OtaCheckResult> {
  return {
    status: 'disabled',
    isUpdateAvailable: false,
    isRollback: false,
    updateId: null,
    createdAt: null,
    message: 'Mobile OTA updates do not apply to Web/Desktop builds.',
  };
}

export async function downloadAndApplyOtaUpdate(
  _options?: OtaOperationOptions
): Promise<OtaApplyResult> {
  return {
    status: 'disabled',
    applied: false,
    updateId: null,
    message: 'Mobile OTA updates do not apply to Web/Desktop builds.',
  };
}
