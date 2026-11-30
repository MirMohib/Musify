import * as Updates from 'expo-updates';

import appConfig from '../../../app.json';

export type OtaUpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'up-to-date'
  | 'disabled'
  | 'error';

export interface AppUpdateMetadata {
  appVersion: string;
  enabled: boolean;
  channel: string | null;
  runtimeVersion: string;
  updateId: string | null;
  shortUpdateId: string | null;
  createdAt: string | null;
  isEmbeddedLaunch: boolean;
}

export interface OtaCheckResult {
  status: 'available' | 'up-to-date' | 'disabled' | 'error';
  isUpdateAvailable: boolean;
  isRollback: boolean;
  updateId: string | null;
  createdAt: string | null;
  message: string;
}

export interface OtaApplyResult {
  status: 'ready' | 'up-to-date' | 'disabled' | 'error';
  applied: boolean;
  updateId: string | null;
  message: string;
}

export interface OtaOperationOptions {
  allowInDev?: boolean;
  reloadImmediately?: boolean;
}

function isRunningInDev(options?: OtaOperationOptions): boolean {
  if (options?.allowInDev) return false;
  return typeof __DEV__ !== 'undefined' && Boolean(__DEV__);
}

function formatDateValue(value: unknown): string | null {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value;
  }
  return null;
}

function extractManifestField(manifest: unknown, field: 'id' | 'createdAt'): string | null {
  if (!manifest || typeof manifest !== 'object') return null;
  const raw = (manifest as Record<string, unknown>)[field];
  return field === 'createdAt' ? formatDateValue(raw) : typeof raw === 'string' && raw ? raw : null;
}

/** Returns build metadata and active EAS Update details for the running app bundle. */
export function getAppUpdateMetadata(): AppUpdateMetadata {
  const configuredVersion = appConfig?.expo?.version ?? '1.0.0';
  const updateId = Updates.updateId ?? null;
  return {
    appVersion: configuredVersion,
    enabled: Boolean(Updates.isEnabled),
    channel: Updates.channel ?? null,
    runtimeVersion: Updates.runtimeVersion ?? configuredVersion,
    updateId,
    shortUpdateId: updateId ? updateId.slice(0, 8) : null,
    createdAt: formatDateValue(Updates.createdAt),
    isEmbeddedLaunch: Boolean(Updates.isEmbeddedLaunch),
  };
}

/** Checks the configured EAS Update endpoint for a newer compatible JS/asset bundle. */
export async function checkForOtaUpdate(
  options?: OtaOperationOptions,
): Promise<OtaCheckResult> {
  if (isRunningInDev(options)) {
    return {
      status: 'disabled',
      isUpdateAvailable: false,
      isRollback: false,
      updateId: null,
      createdAt: null,
      message: 'Over-the-air updates only check for releases in standalone builds.',
    };
  }

  if (!Updates.isEnabled) {
    return {
      status: 'disabled',
      isUpdateAvailable: false,
      isRollback: false,
      updateId: null,
      createdAt: null,
      message:
        'Direct OTA updates are not linked yet. Link this project with `npx eas-cli init` and rebuild once.',
    };
  }

  try {
    const result = await Updates.checkForUpdateAsync();
    if (result.isAvailable || result.isRollBackToEmbedded) {
      return {
        status: 'available',
        isUpdateAvailable: true,
        isRollback: Boolean(result.isRollBackToEmbedded),
        updateId: extractManifestField(result.manifest, 'id'),
        createdAt: extractManifestField(result.manifest, 'createdAt'),
        message: 'A new version of Musify is available to download.',
      };
    }

    return {
      status: 'up-to-date',
      isUpdateAvailable: false,
      isRollback: false,
      updateId: Updates.updateId ?? null,
      createdAt: formatDateValue(Updates.createdAt),
      message: 'You are on the latest version of Musify.',
    };
  } catch (err) {
    return {
      status: 'error',
      isUpdateAvailable: false,
      isRollback: false,
      updateId: null,
      createdAt: null,
      message:
        err instanceof Error && err.message
          ? err.message
          : 'Could not check for updates right now.',
    };
  }
}

/** Downloads the pending OTA bundle and reloads the app unless reloadImmediately is false. */
export async function downloadAndApplyOtaUpdate(
  options?: OtaOperationOptions,
): Promise<OtaApplyResult> {
  if (isRunningInDev(options)) {
    return {
      status: 'disabled',
      applied: false,
      updateId: null,
      message: 'Over-the-air updates are disabled in development builds.',
    };
  }

  if (!Updates.isEnabled) {
    return {
      status: 'disabled',
      applied: false,
      updateId: null,
      message: 'Direct OTA updates are not linked for this build yet.',
    };
  }

  try {
    const fetchResult = await Updates.fetchUpdateAsync();
    if (!fetchResult.isNew && !fetchResult.isRollBackToEmbedded) {
      return {
        status: 'up-to-date',
        applied: false,
        updateId: Updates.updateId ?? null,
        message: 'You already have the latest update downloaded.',
      };
    }

    const fetchedId = extractManifestField(fetchResult.manifest, 'id');
    if (options?.reloadImmediately !== false) {
      await Updates.reloadAsync();
    }

    return {
      status: 'ready',
      applied: true,
      updateId: fetchedId,
      message: 'Update downloaded. Restarting Musify...',
    };
  } catch (err) {
    return {
      status: 'error',
      applied: false,
      updateId: null,
      message:
        err instanceof Error && err.message
          ? err.message
          : 'Failed to download the update. Please try again.',
    };
  }
}
