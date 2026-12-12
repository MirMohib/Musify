import {
  __resetDeviceTelemetryCacheForTests,
  buildDeviceTelemetryPayload,
  getOrCreateDeviceInstallId,
  sendDeviceHeartbeat,
} from '@/services/telemetry/deviceTelemetryService';
import { useAuthStore } from '@/store/useAuthStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useSettingsStore } from '@/store/useSettingsStore';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const adminAuth = require('../../admin-dashboard/api/_auth.js');

describe('deviceTelemetryService & Super Admin auth helpers', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    __resetDeviceTelemetryCacheForTests();
    useSettingsStore.setState((s) => ({
      ...s,
      settings: { ...s.settings, offlineOnly: false },
      profile: { ...s.profile, name: 'Mir Mohib Ali' },
    }));
    useAuthStore.setState((s) => ({
      ...s,
      user: {
        id: '11111111-2222-3333-4444-555555555555',
        email: 'mohib@example.com',
        userMetadata: {},
      },
    }));
    usePlayerStore.setState((s) => ({
      ...s,
      isPlaying: true,
      currentTrack: {
        id: 'trk-1',
        sourceId: 'audius',
        sourceTrackId: '1',
        title: 'Ishq Hularey',
        artist: 'Zain Zohaib',
        durationMs: 240000,
        isDownloadable: false,
      },
    }));
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('generates a stable msfy_ install ID and builds complete telemetry payload', async () => {
    const id1 = await getOrCreateDeviceInstallId();
    const id2 = await getOrCreateDeviceInstallId();
    expect(id1).toMatch(/^msfy_/);
    expect(id2).toBe(id1);

    const payload = await buildDeviceTelemetryPayload(true);
    expect(payload.p_device_id).toBe(id1);
    expect(payload.p_is_launch).toBe(true);
    expect(payload.p_user_email).toBe('mohib@example.com');
    expect(payload.p_user_name).toBe('Mir Mohib Ali');
    expect(payload.p_now_playing).toBe('Ishq Hularey — Zain Zohaib');
    expect(payload.p_is_playing).toBe(true);
    expect(payload.p_app_version).toBe('1.0.0');
  });

  it('posts heartbeat to report_musify_device_heartbeat RPC and skips in offlineOnly mode', async () => {
    const mockFetch = jest.fn(async () => ({
      ok: true,
      status: 204,
      text: async () => '',
    })) as unknown as typeof fetch;
    global.fetch = mockFetch;

    const ok = await sendDeviceHeartbeat({ isLaunch: true });
    expect(ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = (mockFetch as unknown as jest.Mock).mock.calls[0];
    expect(String(calledUrl)).toContain('/rest/v1/rpc/report_musify_device_heartbeat');
    expect(calledInit.method).toBe('POST');

    // Offline-only mode must skip outbound telemetry
    useSettingsStore.setState((s) => ({
      ...s,
      settings: { ...s.settings, offlineOnly: true },
    }));
    const skipped = await sendDeviceHeartbeat({ isLaunch: false });
    expect(skipped).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('verifies env-configured admin login and signed session tokens securely', () => {
    const prevUser = process.env.ADMIN_USERNAME;
    const prevPass = process.env.ADMIN_PASSWORD;

    // No credentials configured -> nobody can sign in (no hardcoded fallback).
    delete process.env.ADMIN_USERNAME;
    delete process.env.ADMIN_PASSWORD;
    expect(adminAuth.isAdminLoginConfigured()).toBe(false);
    expect(adminAuth.verifyAdminLogin('admin@console.dev', 'Ops@Console2026')).toBe(false);

    // Too-short password is rejected as "not configured".
    process.env.ADMIN_USERNAME = 'owner@example.com';
    process.env.ADMIN_PASSWORD = 'short';
    expect(adminAuth.isAdminLoginConfigured()).toBe(false);

    process.env.ADMIN_PASSWORD = 'a-very-long-test-password';
    expect(adminAuth.isAdminLoginConfigured()).toBe(true);
    expect(adminAuth.verifyAdminLogin('owner@example.com', 'a-very-long-test-password')).toBe(true);
    expect(adminAuth.verifyAdminLogin('OWNER@EXAMPLE.COM', 'a-very-long-test-password')).toBe(true);
    expect(adminAuth.verifyAdminLogin('attacker@example.com', 'a-very-long-test-password')).toBe(false);
    expect(adminAuth.verifyAdminLogin('owner@example.com', 'wrong-password-123')).toBe(false);

    const token = adminAuth.createSessionToken();
    const authedReq = {
      headers: {
        cookie: `ops_session=${encodeURIComponent(token)}`,
      },
    };
    const tamperedReq = {
      headers: {
        cookie: `ops_session=${encodeURIComponent(token)}tampered`,
      },
    };

    expect(adminAuth.isAuthenticatedRequest(authedReq)).toBe(true);
    expect(adminAuth.isAuthenticatedRequest(tamperedReq)).toBe(false);

    // Changing the password invalidates existing sessions.
    process.env.ADMIN_PASSWORD = 'another-long-test-password';
    expect(adminAuth.isAuthenticatedRequest(authedReq)).toBe(false);

    if (prevUser === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = prevUser;
    if (prevPass === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPass;
  });
});
