import * as ExpoAudio from 'expo-audio';

import { audioService } from '@/services/audio/AudioService';
import { usePlayerStore } from '@/store/usePlayerStore';
import type { Track } from '@/types/music';

describe('AudioService lock-screen metadata & seeking', () => {
  const mockPlayer = (
    ExpoAudio as unknown as {
      __mockPlayer: {
        replace: jest.Mock;
        setActiveForLockScreen: jest.Mock;
        play: jest.Mock;
        seekTo: jest.Mock;
        addListener: jest.Mock;
      };
    }
  ).__mockPlayer;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prefers localArtworkUri over remote artworkUrl for offline lock-screen controls', async () => {
    const track: Track = {
      id: 'archive:offline-art',
      sourceId: 'archive',
      sourceTrackId: 'offline-art',
      title: 'Offline Track',
      artist: 'Archive Artist',
      album: 'Archive Album',
      durationMs: 120000,
      artworkUrl: 'https://archive.org/services/img/offline-art',
      localArtworkUri: 'file:///mock-documents/musify_artwork/archive_offline-art.jpg',
      isDownloadable: true,
    };

    await audioService.loadAndPlay('file:///mock-documents/musify_downloads/track.mp3', track);

    expect(mockPlayer.replace).toHaveBeenCalledWith({
      uri: 'file:///mock-documents/musify_downloads/track.mp3',
      name: 'Offline Track',
    });
    expect(mockPlayer.setActiveForLockScreen).toHaveBeenCalledWith(true, {
      title: 'Offline Track',
      artist: 'Archive Artist',
      albumTitle: 'Archive Album',
      artworkUrl: 'file:///mock-documents/musify_artwork/archive_offline-art.jpg',
    });
    expect(mockPlayer.play).toHaveBeenCalled();
  });

  it('falls back to artworkUrl when localArtworkUri is unset', async () => {
    const track: Track = {
      id: 'audius:online-art',
      sourceId: 'audius',
      sourceTrackId: 'online-art',
      title: 'Online Track',
      artist: 'Audius Artist',
      album: 'Audius Album',
      durationMs: 90000,
      artworkUrl: 'https://img.audius.co/cover.jpg',
      isDownloadable: false,
    };

    await audioService.loadAndPlay('https://stream.audius.co/online-art', track);

    expect(mockPlayer.setActiveForLockScreen).toHaveBeenCalledWith(true, {
      title: 'Online Track',
      artist: 'Audius Artist',
      albumTitle: 'Audius Album',
      artworkUrl: 'https://img.audius.co/cover.jpg',
    });
  });

  it('seeks with zero tolerance and prevents stale status ticks from snapping positionMs back', async () => {
    await audioService.dispose();
    jest.clearAllMocks();

    const track: Track = {
      id: 'custom:seek-test',
      sourceId: 'custom',
      sourceTrackId: 'seek-test',
      title: 'Seek Test Track',
      artist: 'Test Artist',
      durationMs: 240000,
      streamUrl: 'https://example.com/stream/seek-test',
      isDownloadable: true,
    };

    await audioService.loadAndPlay(track.streamUrl!, track);
    const statusCallback = mockPlayer.addListener.mock.calls.find(
      (call) => call[0] === 'playbackStatusUpdate'
    )?.[1] as ((status: Record<string, unknown>) => void) | undefined;
    expect(statusCallback).toBeDefined();

    usePlayerStore.getState().initAudio();
    await usePlayerStore.getState().seekTo(120000);

    expect(mockPlayer.seekTo).toHaveBeenCalledWith(120, 0, 0);
    expect(usePlayerStore.getState().positionMs).toBe(120000);

    // Simulate a stale pre-seek 250ms tick arriving while buffering new byte offset
    statusCallback?.({
      isLoaded: true,
      playing: true,
      isBuffering: true,
      currentTime: 8,
      duration: 240,
      didJustFinish: false,
    });
    expect(usePlayerStore.getState().positionMs).toBe(120000);

    // Simulate stream catching up to the sought position
    statusCallback?.({
      isLoaded: true,
      playing: true,
      isBuffering: false,
      currentTime: 120.4,
      duration: 240,
      didJustFinish: false,
    });
    expect(usePlayerStore.getState().positionMs).toBe(120400);
  });
});
