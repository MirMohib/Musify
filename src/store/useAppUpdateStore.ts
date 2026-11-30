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
      const sameDismissedUpdate =
        Boolean(result.updateId) &&
        get().dismissed &&
        result.updateId === get().availableUpdateId;

      set({
        status: 'available',
        availableUpdateId: result.updateId,
        statusMessage: result.message,
        lastCheckedAt: checkedAt,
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
        : {}),
    });

    return result;
  },

  applyUpdate: async (options) => {
    set({
      status: 'downloading',
      statusMessage: 'Downloading the latest Musify update...',
    });

    const result = await downloadAndApplyOtaUpdate(options);
    if (result.applied) {
      set({
        status: 'ready',
        bannerVisible: false,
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

  dismissBanner: () =>
    set({
      bannerVisible: false,
      dismissed: true,
    }),

  reset: () => set({ ...initialState }),
}));
