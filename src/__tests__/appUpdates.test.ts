import * as Updates from 'expo-updates';

import {
  checkForOtaUpdate,
  downloadAndApplyOtaUpdate,
  getAppUpdateMetadata,
} from '@/services/updates/appUpdateService';
import { useAppUpdateStore } from '@/store/useAppUpdateStore';

type MutableUpdates = Record<string, unknown>;

function setMockUpdates(overrides: Partial<Record<string, unknown>>) {
  const target = Updates as unknown as MutableUpdates;
  Object.assign(target, overrides);
}

describe('appUpdateService & useAppUpdateStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppUpdateStore.getState().reset();
    setMockUpdates({
      isEnabled: false,
      isEmbeddedLaunch: true,
      updateId: null,
      channel: null,
      runtimeVersion: '1.0.0',
      createdAt: null,
    });
  });

  it('reports metadata accurately when unlinked vs running an OTA update', () => {
    const unlinked = getAppUpdateMetadata();
    expect(unlinked.appVersion).toBe('1.0.0');
    expect(unlinked.enabled).toBe(false);
    expect(unlinked.shortUpdateId).toBeNull();
    expect(unlinked.isEmbeddedLaunch).toBe(true);

    const createdAt = new Date('2026-11-30T10:00:00.000Z');
    setMockUpdates({
      isEnabled: true,
      isEmbeddedLaunch: false,
      updateId: 'abcd1234-5678-90ef-1234-567890abcdef',
      channel: 'production',
      runtimeVersion: '1.0.0',
      createdAt,
    });

    const active = getAppUpdateMetadata();
    expect(active.enabled).toBe(true);
    expect(active.channel).toBe('production');
    expect(active.shortUpdateId).toBe('abcd1234');
    expect(active.createdAt).toBe(createdAt.toISOString());
    expect(active.isEmbeddedLaunch).toBe(false);
  });

  it('guards against running OTA checks in __DEV__ or unlinked builds', async () => {
    const devBlocked = await checkForOtaUpdate();
    expect(devBlocked.status).toBe('disabled');
    expect(Updates.checkForUpdateAsync).not.toHaveBeenCalled();

    const unlinked = await checkForOtaUpdate({ allowInDev: true });
    expect(unlinked.status).toBe('disabled');
    expect(Updates.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  it('detects available OTA updates and handles up-to-date and error states', async () => {
    setMockUpdates({ isEnabled: true, channel: 'production' });

    (Updates.checkForUpdateAsync as jest.Mock).mockResolvedValueOnce({
      isAvailable: true,
      isRollBackToEmbedded: false,
      manifest: {
        id: 'update-9999',
        createdAt: '2026-11-30T12:00:00.000Z',
      },
      reason: undefined,
    });

    const available = await checkForOtaUpdate({ allowInDev: true });
    expect(available.status).toBe('available');
    expect(available.isUpdateAvailable).toBe(true);
    expect(available.updateId).toBe('update-9999');
    expect(available.createdAt).toBe('2026-11-30T12:00:00.000Z');

    (Updates.checkForUpdateAsync as jest.Mock).mockResolvedValueOnce({
      isAvailable: false,
      isRollBackToEmbedded: false,
      manifest: undefined,
      reason: 'noUpdateAvailableOnServer',
    });

    const upToDate = await checkForOtaUpdate({ allowInDev: true });
    expect(upToDate.status).toBe('up-to-date');
    expect(upToDate.isUpdateAvailable).toBe(false);

    (Updates.checkForUpdateAsync as jest.Mock).mockRejectedValueOnce(
      new Error('Network timeout'),
    );

    const errored = await checkForOtaUpdate({ allowInDev: true });
    expect(errored.status).toBe('error');
    expect(errored.message).toBe('Network timeout');
  });

  it('downloads and reloads app when update is fetched, and respects reloadImmediately flag', async () => {
    setMockUpdates({ isEnabled: true, channel: 'production' });
    (Updates.fetchUpdateAsync as jest.Mock).mockResolvedValueOnce({
      isNew: true,
      isRollBackToEmbedded: false,
      manifest: { id: 'update-1001' },
    });

    const applied = await downloadAndApplyOtaUpdate({ allowInDev: true });
    expect(applied.status).toBe('ready');
    expect(applied.applied).toBe(true);
    expect(applied.updateId).toBe('update-1001');
    expect(Updates.reloadAsync).toHaveBeenCalledTimes(1);

    jest.clearAllMocks();
    (Updates.fetchUpdateAsync as jest.Mock).mockResolvedValueOnce({
      isNew: true,
      isRollBackToEmbedded: false,
      manifest: { id: 'update-1002' },
    });

    const stagedOnly = await downloadAndApplyOtaUpdate({
      allowInDev: true,
      reloadImmediately: false,
    });
    expect(stagedOnly.applied).toBe(true);
    expect(Updates.reloadAsync).not.toHaveBeenCalled();
  });

  it('manages banner visibility, cooldown, dismissal, and apply flow in useAppUpdateStore', async () => {
    setMockUpdates({ isEnabled: true, channel: 'production' });
    (Updates.checkForUpdateAsync as jest.Mock).mockResolvedValue({
      isAvailable: true,
      isRollBackToEmbedded: false,
      manifest: { id: 'ota-release-42' },
      reason: undefined,
    });

    const firstCheck = await useAppUpdateStore
      .getState()
      .checkInBackground({ allowInDev: true });
    expect(firstCheck?.status).toBe('available');
    expect(useAppUpdateStore.getState().bannerVisible).toBe(true);
    expect(useAppUpdateStore.getState().availableUpdateId).toBe('ota-release-42');

    // Dismissing hides banner; cooldown prevents redundant checks.
    useAppUpdateStore.getState().dismissBanner();
    expect(useAppUpdateStore.getState().bannerVisible).toBe(false);
    expect(useAppUpdateStore.getState().dismissed).toBe(true);

    const skippedCooldown = await useAppUpdateStore
      .getState()
      .checkInBackground({ allowInDev: true });
    expect(skippedCooldown).toBeNull();

    // Manual check clears dismissal so the prompt can appear again.
    await useAppUpdateStore.getState().checkManually({ allowInDev: true });
    expect(useAppUpdateStore.getState().bannerVisible).toBe(true);

    (Updates.fetchUpdateAsync as jest.Mock).mockResolvedValueOnce({
      isNew: true,
      isRollBackToEmbedded: false,
      manifest: { id: 'ota-release-42' },
    });
    const applyRes = await useAppUpdateStore
      .getState()
      .applyUpdate({ allowInDev: true });
    expect(applyRes.applied).toBe(true);
    expect(useAppUpdateStore.getState().status).toBe('ready');
    expect(useAppUpdateStore.getState().bannerVisible).toBe(false);
  });
});
