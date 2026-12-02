import { create } from 'zustand';

import { Themes, type ThemeColors } from '@/constants/theme';
import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  getKvJson,
  setKvJson,
} from '@/services/storage/database';
import type { AppSettings, UserProfile } from '@/types/music';
import { sanitizeAppSettings, sanitizeUserProfile } from '@/utils/security';

const SETTINGS_KEY = 'musify_settings_v1';
const PROFILE_KEY = 'musify_profile_v1';

interface SettingsState {
  settings: AppSettings;
  profile: UserProfile;
  isHydrated: boolean;
  isProfileDrawerOpen: boolean;
  hydrate: () => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  updateProfile: (partial: Partial<UserProfile>) => Promise<void>;
  completeOnboarding: (partial: Partial<UserProfile>) => Promise<void>;
  resetToOnboarding: () => Promise<void>;
  openProfileDrawer: () => void;
  closeProfileDrawer: () => void;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  profile: DEFAULT_PROFILE,
  isHydrated: false,
  isProfileDrawerOpen: false,

  hydrate: async () => {
    const [savedSettings, savedProfile] = await Promise.all([
      getKvJson<AppSettings>(SETTINGS_KEY),
      getKvJson<UserProfile>(PROFILE_KEY),
    ]);
    set({
      settings: savedSettings
        ? { ...DEFAULT_SETTINGS, ...sanitizeAppSettings(savedSettings) }
        : DEFAULT_SETTINGS,
      profile: savedProfile
        ? { ...DEFAULT_PROFILE, ...sanitizeUserProfile(savedProfile, { allowLocalAvatar: true }) }
        : DEFAULT_PROFILE,
      isHydrated: true,
    });
  },

  updateSettings: async (partial) => {
    const cleanPartial = sanitizeAppSettings(partial);
    const next = { ...get().settings, ...cleanPartial };
    set({ settings: next });
    await setKvJson(SETTINGS_KEY, next);
  },

  updateProfile: async (partial) => {
    const cleanPartial = sanitizeUserProfile(partial, { allowLocalAvatar: true });
    const next = { ...get().profile, ...cleanPartial };
    set({ profile: next });
    await setKvJson(PROFILE_KEY, next);
  },

  completeOnboarding: async (partial) => {
    const cleanPartial = sanitizeUserProfile(partial, { allowLocalAvatar: true });
    const next: UserProfile = {
      ...get().profile,
      ...cleanPartial,
      onboarded: true,
    };
    set({ profile: next });
    await setKvJson(PROFILE_KEY, next);
  },

  resetToOnboarding: async () => {
    const next: UserProfile = {
      ...get().profile,
      onboarded: false,
    };
    set({ profile: next });
    await setKvJson(PROFILE_KEY, next);
  },

  openProfileDrawer: () => set({ isProfileDrawerOpen: true }),
  closeProfileDrawer: () => set({ isProfileDrawerOpen: false }),
}));

export function useAppTheme(): ThemeColors {
  const mode = useSettingsStore((s) => s.settings.themeMode);
  return Themes[mode] ?? Themes.dark;
}
