import { Platform } from 'react-native';
import { create } from 'zustand';

import {
  checkForOtaUpdate,
  downloadAndApplyOtaUpdate,
  type OtaApplyResult,
  type OtaCheckResult,
  type OtaOperationOptions,
  type OtaUpdateStatus,
} from '@/services/updates/appUpdateService';

const AUTO_CHECK_COOLDOWN_MS = 15 * 60 * 1000;
const DISMISSED_UPDATE_KEY = 'musify:ota_dismissed_update_id';

function readPersistedDismissedId(): string | null {
  if (Platform.OS !== 'web') return null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(DISMISSED_UPDATE_KEY);
    }
  } catch {
    // Ignore unavailable web storage
  }
  return null;
}

function writePersistedDismissedId(id: string | null): void {
  if (Platform.OS !== 'web') return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (id) {
        window.localStorage.setItem(DISMISSED_UPDATE_KEY, id);
      } else {
        window.localStorage.removeItem(DISMISSED_UPDATE_KEY);
      }
    }
  } catch {
    // Ignore unavailable web storage
  }
}

interface AppUpdateState {
  status: OtaUpdateStatus;
  bannerVisible: boolean;
  dismissed: boolean;
  availableUpdateId: string | null;
  statusMessage: string | null;
  lastCheckedAt: number | null;
  checkInBackground: (options?: OtaOperationOptions) => Promise<OtaCheckResult | null>;
  checkManually: (options?: OtaOperationOptions) => Promise<OtaCheckResult>;
  applyUpdate: (options?: OtaOperationOptions) => Promise<OtaApplyResult>;
  dismissBanner: () => void;
  reset: () => void;
}

const initialState = {
  status: 'idle' as OtaUpdateStatus,
  bannerVisible: false,
  dismissed: false,
  availableUpdateId: null as string | null,
  statusMessage: null as string | null,
  lastCheckedAt: null as number | null,
};

/** Coordinates silent launch checks, manual checks in Settings, and the in-app update banner. */
export const useAppUpdateStore = create<AppUpdateState>((set, get) => ({
  ...initialState,

  checkInBackground: async (options) => {
    const state = get();
    if (
      state.status === 'checking' ||
      state.status === 'downloading' ||
      state.status === 'available'
    ) {
      return null;
    }
    if (state.lastCheckedAt && Date.now() - state.lastCheckedAt < AUTO_CHECK_COOLDOWN_MS) {
      return null;
    }

    set({ status: 'checking' });
    const result = await checkForOtaUpdate(options);
    const checkedAt = Date.now();

    if (result.status === 'available') {
      const persistedDismissedId = readPersistedDismissedId();
      const sameDismissedUpdate =
        Boolean(result.updateId) &&
        ((get().dismissed && result.updateId === get().availableUpdateId) ||
          result.updateId === persistedDismissedId);

      set({
        status: 'available',
        availableUpdateId: result.updateId,
        statusMessage: result.message,
        lastCheckedAt: checkedAt,
        dismissed: sameDismissedUpdate,
        bannerVisible: !sameDismissedUpdate,
      });
    } else if (result.status === 'disabled') {
      set({
        status: 'disabled',
        statusMessage: result.message,
        lastCheckedAt: checkedAt,
        bannerVisible: false,
      });
    } else if (result.status === 'up-to-date') {
      set({
        status: 'up-to-date',
        statusMessage: result.message,
        lastCheckedAt: checkedAt,
        bannerVisible: false,
      });
    } else {
      set({
        status: 'idle',
        lastCheckedAt: checkedAt,
      });
    }

    return result;
  },

  checkManually: async (options) => {
    set({ status: 'checking' });
    const result = await checkForOtaUpdate(options);
    const checkedAt = Date.now();

    if (result.status === 'available') {
      writePersistedDismissedId(null);
    }

    set({
      status: result.status,
      statusMessage: result.message,
      lastCheckedAt: checkedAt,
      ...(result.status === 'available'
        ? {
            availableUpdateId: result.updateId,
            bannerVisible: true,
            dismissed: false,
          }
        : {
            bannerVisible: false,
          }),
    });

    return result;
  },

  applyUpdate: async (options) => {
    const targetId = get().availableUpdateId;
    set({
      status: 'downloading',
      statusMessage: 'Downloading the latest Musify update...',
    });

    const result = await downloadAndApplyOtaUpdate(options);
    if (result.applied) {
      writePersistedDismissedId(result.updateId ?? targetId ?? null);
      set({
        status: 'ready',
        bannerVisible: false,
        dismissed: true,
        statusMessage: result.message,
      });
    } else if (result.status === 'error') {
      set({
        status: 'error',
        bannerVisible: true,
        statusMessage: result.message,
      });
    } else {
      set({
        status: result.status,
        bannerVisible: false,
        statusMessage: result.message,
      });
    }

    return result;
  },

  dismissBanner: () => {
    const currentId = get().availableUpdateId;
    if (currentId) {
      writePersistedDismissedId(currentId);
    }
    set({
      bannerVisible: false,
      dismissed: true,
    });
  },

  reset: () => {
    writePersistedDismissedId(null);
    set({ ...initialState });
  },
}));
