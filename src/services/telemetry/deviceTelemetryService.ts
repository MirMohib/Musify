/**
 * Pure-JS Cross-Platform Device Heartbeat Telemetry for Musify Super Admin Fleet Console.
 * Uses only pre-bundled modules (`expo-device`, `react-native`, existing KV database & Supabase fetch)
 * so it ships 100% via Direct OTA with zero new APK / IPA / EXE / DMG builds required.
 */

import * as Device from 'expo-device';
import { AppState, Platform } from 'react-native';

import {
  isSupabaseConfigured,
  supabaseFetch,
} from '@/services/auth/supabaseAuthService';
import { getKvJson, setKvJson } from '@/services/storage/database';
import { getAppUpdateMetadata } from '@/services/updates/appUpdateService';
import { useAuthStore } from '@/store/useAuthStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useSettingsStore } from '@/store/useSettingsStore';

const DEVICE_INSTALL_ID_KEY = 'musify_device_install_id_v1';
const HEARTBEAT_INTERVAL_MS = 90 * 1000; // 90s keep-alive -> Online threshold = 3 mins
const STATE_CHANGE_DEBOUNCE_MS = 3500;

export interface DeviceTelemetryPayload {
  p_device_id: string;
  p_platform: string;
  p_device_name: string;
  p_device_model: string | null;
  p_brand: string | null;
  p_os_name: string | null;
  p_os_version: string | null;
  p_device_type: string;
  p_app_version: string;
  p_ota_update_id: string | null;
  p_ota_channel: string | null;
  p_user_id: string | null;
  p_user_email: string | null;
  p_user_name: string | null;
  p_now_playing: string | null;
  p_is_playing: boolean;
  p_is_launch: boolean;
}

let cachedDeviceId: string | null = null;
let resolvingDeviceId: Promise<string> | null = null;

function generateUuidV4(): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const rand = (Math.random() * 16) | 0;
    const val = ch === 'x' ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

export async function getOrCreateDeviceInstallId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  if (resolvingDeviceId) return resolvingDeviceId;

  resolvingDeviceId = (async () => {
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const existingWeb = window.localStorage.getItem(DEVICE_INSTALL_ID_KEY);
          if (existingWeb && existingWeb.length >= 8) {
            cachedDeviceId = existingWeb;
            return existingWeb;
          }
        }
      } catch {
        // Ignore web storage restrictions
      }
    }

    try {
      const existingKv = await getKvJson<string>(DEVICE_INSTALL_ID_KEY);
      if (typeof existingKv === 'string' && existingKv.length >= 8) {
        cachedDeviceId = existingKv;
        if (Platform.OS === 'web') {
          try {
            window?.localStorage?.setItem(DEVICE_INSTALL_ID_KEY, existingKv);
          } catch {
            // Ignore
          }
        }
        return existingKv;
      }
    } catch {
      // Fall through to generate a fresh install ID
    }

    const freshId = `msfy_${generateUuidV4()}`;
    cachedDeviceId = freshId;

    if (Platform.OS === 'web') {
      try {
        window?.localStorage?.setItem(DEVICE_INSTALL_ID_KEY, freshId);
      } catch {
        // Ignore
      }
    }

    try {
      await setKvJson(DEVICE_INSTALL_ID_KEY, freshId);
    } catch {
      // Ignore SQLite/KV write failures in restricted environments
    }

    return freshId;
  })();

  try {
    return await resolvingDeviceId;
  } finally {
    resolvingDeviceId = null;
  }
}

function parseWebEnvironment(): {
  platform: string;
  deviceName: string;
  deviceModel: string | null;
  brand: string | null;
  osName: string;
  osVersion: string | null;
  deviceType: string;
} {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const winObj = typeof window !== 'undefined' ? window : undefined;
  const electronApi = winObj?.electronAPI;

  let hostOs = 'Web';
  let osVersion: string | null = null;

  if (/Windows NT 10\.0/i.test(ua)) {
    hostOs = 'Windows';
    osVersion = '10 / 11';
  } else if (/Windows NT (\d+\.\d+)/i.test(ua)) {
    hostOs = 'Windows';
    osVersion = RegExp.$1 || null;
  } else if (/Mac OS X (\d+[._]\d+(?:[._]\d+)?)/i.test(ua)) {
    hostOs = 'macOS';
    osVersion = (RegExp.$1 || '').replace(/_/g, '.') || null;
  } else if (/Android (\d+(?:\.\d+)?)/i.test(ua)) {
    hostOs = 'Android';
    osVersion = RegExp.$1 || null;
  } else if (/(?:iPhone|iPad|iPod).*OS (\d+_\d+)/i.test(ua)) {
    hostOs = 'iOS';
    osVersion = (RegExp.$1 || '').replace(/_/g, '.') || null;
  } else if (/Linux/i.test(ua)) {
    hostOs = 'Linux';
  }

  const arch =
    /arm64|aarch64/i.test(ua)
      ? 'ARM64'
      : /x64|Win64|WOW64|x86_64/i.test(ua)
        ? 'x64'
        : null;

  if (electronApi?.isElectron) {
    const rawPlat = electronApi.platform || '';
    const platform =
      rawPlat === 'win32'
        ? 'windows'
        : rawPlat === 'darwin'
          ? 'macos'
          : rawPlat === 'linux'
            ? 'linux'
            : hostOs.toLowerCase();

    const osLabel =
      platform === 'windows'
        ? 'Windows'
        : platform === 'macos'
          ? 'macOS'
          : platform === 'linux'
            ? 'Linux'
            : hostOs;

    return {
      platform,
      deviceName: `${osLabel} Desktop PC`,
      deviceModel: arch ? `Musify Desktop (${arch})` : 'Musify Desktop',
      brand: platform === 'macos' ? 'Apple' : 'Desktop PC',
      osName: osLabel,
      osVersion,
      deviceType: 'Desktop',
    };
  }

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return {
    platform: 'web',
    deviceName: `${browser} on ${hostOs}`,
    deviceModel: arch ? `${browser} (${arch})` : browser,
    brand: browser,
    osName: hostOs,
    osVersion,
    deviceType: 'Browser',
  };
}

export async function buildDeviceTelemetryPayload(
  isLaunch = false
): Promise<DeviceTelemetryPayload> {
  const deviceId = await getOrCreateDeviceInstallId();
  const updateMeta = getAppUpdateMetadata();
  const authState = useAuthStore.getState();
  const settingsState = useSettingsStore.getState();
  const playerState = usePlayerStore.getState();

  let platform: string = Platform.OS;
  let deviceName = 'Unknown Device';
  let deviceModel: string | null = null;
  let brand: string | null = null;
  let osName: string | null = null;
  let osVersion: string | null = null;
  let deviceType = 'Phone';

  if (Platform.OS === 'web') {
    const webInfo = parseWebEnvironment();
    platform = webInfo.platform;
    deviceName = webInfo.deviceName;
    deviceModel = webInfo.deviceModel;
    brand = webInfo.brand;
    osName = webInfo.osName;
    osVersion = webInfo.osVersion;
    deviceType = webInfo.deviceType;
  } else {
    const rawBrand = Device.brand || Device.manufacturer || null;
    brand = rawBrand || (Platform.OS === 'ios' ? 'Apple' : 'Android');
    deviceModel = Device.modelName || null;
    deviceName =
      Device.deviceName ||
      Device.modelName ||
      (Platform.OS === 'ios' ? 'iPhone' : 'Android Phone');
    osName = Device.osName || (Platform.OS === 'ios' ? 'iOS' : 'Android');
    osVersion =
      Device.osVersion ||
      (Platform.Version !== undefined ? String(Platform.Version) : null);
    deviceType = Device.deviceType === 2 ? 'Tablet' : 'Phone';
  }

  const user = authState.user;
  const profileName = settingsState.profile?.name?.trim() || '';
  const resolvedUserName =
    profileName && profileName.toLowerCase() !== 'listener'
      ? profileName
      : user?.email
        ? user.email.split('@')[0]
        : profileName || 'Guest';

  const track = playerState.currentTrack;
  const nowPlaying = track
    ? `${track.title}${track.artist ? ` — ${track.artist}` : ''}`
    : null;

  return {
    p_device_id: deviceId,
    p_platform: platform,
    p_device_name: deviceName,
    p_device_model: deviceModel,
    p_brand: brand,
    p_os_name: osName,
    p_os_version: osVersion,
    p_device_type: deviceType,
    p_app_version: updateMeta.appVersion || '1.0.0',
    p_ota_update_id:
      updateMeta.shortUpdateId ?? (updateMeta.isEmbeddedLaunch ? 'embedded' : null),
    p_ota_channel: updateMeta.channel ?? platform,
    p_user_id: user?.id ?? null,
    p_user_email: user?.email ?? null,
    p_user_name: resolvedUserName,
    p_now_playing: nowPlaying,
    p_is_playing: Boolean(track && playerState.isPlaying),
    p_is_launch: isLaunch,
  };
}

let inflightHeartbeat: Promise<boolean> | null = null;

export async function sendDeviceHeartbeat(options?: {
  isLaunch?: boolean;
}): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  if (useSettingsStore.getState().settings?.offlineOnly) return false;
  if (inflightHeartbeat && !options?.isLaunch) return inflightHeartbeat;

  const task = (async () => {
    try {
      const payload = await buildDeviceTelemetryPayload(Boolean(options?.isLaunch));
      const accessToken = useAuthStore.getState().session?.accessToken;
      const res = await supabaseFetch('/rest/v1/rpc/report_musify_device_heartbeat', {
        method: 'POST',
        accessToken,
        body: payload,
      });
      return res.ok;
    } catch {
      return false;
    }
  })();

  inflightHeartbeat = task;
  try {
    return await task;
  } finally {
    if (inflightHeartbeat === task) {
      inflightHeartbeat = null;
    }
  }
}

export function startDeviceTelemetryLoop(): () => void {
  let stopped = false;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const scheduleQuickHeartbeat = () => {
    if (stopped) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (!stopped) {
        sendDeviceHeartbeat({ isLaunch: false }).catch(() => {});
      }
    }, STATE_CHANGE_DEBOUNCE_MS);
  };

  // Initial launch registration
  sendDeviceHeartbeat({ isLaunch: true }).catch(() => {});

  // Periodic keep-alive while active
  const intervalId = setInterval(() => {
    if (stopped) return;
    if (AppState.currentState && AppState.currentState !== 'active') return;
    sendDeviceHeartbeat({ isLaunch: false }).catch(() => {});
  }, HEARTBEAT_INTERVAL_MS);

  // Foreground resume ping
  const appStateSub = AppState.addEventListener('change', (nextState) => {
    if (!stopped && nextState === 'active') {
      sendDeviceHeartbeat({ isLaunch: false }).catch(() => {});
    }
  });

  // React to auth login/logout
  let lastUserId = useAuthStore.getState().user?.id ?? null;
  const unsubAuth = useAuthStore.subscribe((state) => {
    const nextUserId = state.user?.id ?? null;
    if (nextUserId !== lastUserId) {
      lastUserId = nextUserId;
      scheduleQuickHeartbeat();
    }
  });

  // React to song / play-pause changes
  let lastTrackKey = `${usePlayerStore.getState().currentTrack?.id ?? ''}:${usePlayerStore.getState().isPlaying}`;
  const unsubPlayer = usePlayerStore.subscribe((state) => {
    const nextKey = `${state.currentTrack?.id ?? ''}:${state.isPlaying}`;
    if (nextKey !== lastTrackKey) {
      lastTrackKey = nextKey;
      scheduleQuickHeartbeat();
    }
  });

  return () => {
    stopped = true;
    if (debounceTimer) clearTimeout(debounceTimer);
    clearInterval(intervalId);
    appStateSub.remove();
    unsubAuth();
    unsubPlayer();
  };
}

/** Test helper to reset cached install ID between unit tests. */
export function __resetDeviceTelemetryCacheForTests(): void {
  cachedDeviceId = null;
  resolvingDeviceId = null;
  inflightHeartbeat = null;
}
