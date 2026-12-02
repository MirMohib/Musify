import { Platform } from 'react-native';

import { audioService } from '@/services/audio/AudioService';
import { archiveSourceProvider } from '@/services/sources/archiveSource';
import * as db from '@/services/storage/database';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';

jest.mock('@/services/audio/AudioService', () => ({
  audioService: {
    initialize: jest.fn(() => Promise.resolve()),
    loadAndPlay: jest.fn(() => Promise.resolve()),
    play: jest.fn(() => Promise.resolve()),
    pause: jest.fn(() => Promise.resolve()),
    seekTo: jest.fn(() => Promise.resolve()),
    setVolume: jest.fn(() => Promise.resolve()),
    setPlaybackRate: jest.fn(() => Promise.resolve()),
    subscribe: jest.fn(() => jest.fn()),
    dispose: jest.fn(() => Promise.resolve()),
  },
}));

const TRACK_1: Track = {
  id: 'audius:t1',
  sourceId: 'audius',
  sourceTrackId: 't1',
  title: 'Track One',
  artist: 'Artist A',
  durationMs: 180000,
  streamUrl: 'https://example.com/1.mp3',
  isDownloadable: true,
};

const TRACK_2: Track = {
  id: 'archive:t2',
  sourceId: 'archive',
  sourceTrackId: 't2',
  title: 'Track Two',
  artist: 'Artist B',
  durationMs: 200000,
  streamUrl: 'https://example.com/2.mp3',
  isDownloadable: true,
};

const TRACK_LOCAL: Track = {
  id: 'local:t3',
  sourceId: 'local',
  sourceTrackId: 't3',
  title: 'Local Track',
  artist: 'Phone Artist',
  durationMs: 150000,
  localUri: 'file:///mock-documents/local_music/song.mp3',
  streamUrl: 'file:///mock-documents/local_music/song.mp3',
  isDownloadable: false,
};

describe('usePlayerStore & useLibraryStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useSettingsStore.setState({
      settings: { ...db.DEFAULT_SETTINGS, offlineOnly: false },
      isHydrated: true,
    });
    useDownloadStore.setState({ downloads: {}, totalBytesUsed: 0 });
    useLibraryStore.setState({
      tracksById: {
        [TRACK_1.id]: TRACK_1,
        [TRACK_2.id]: TRACK_2,
        [TRACK_LOCAL.id]: TRACK_LOCAL,
      },
      playlists: [],
      likedTrackIds: [],
      recentlyPlayedIds: [],
      playCountsByTrackId: {},
      followedArtists: [],
      hiddenTrackIds: [],
    });
    usePlayerStore.setState({
      currentTrack: null,
      queue: [],
      currentIndex: 0,
      playHistory: [],
      loadedTrackId: null,
      isPlaying: false,
      positionMs: 0,
      durationMs: 0,
      shuffle: false,
      repeatMode: 'off',
      playbackError: null,
    });
  });

  it('plays a track, advances next, rewinds on previous > 3s, and cycles repeat modes', async () => {
    await usePlayerStore.getState().playTrack(TRACK_1, [TRACK_1, TRACK_2], 'Test Queue');
    expect(usePlayerStore.getState().currentTrack?.id).toBe(TRACK_1.id);
    expect(audioService.loadAndPlay).toHaveBeenCalledWith(TRACK_1.streamUrl, TRACK_1);

    await usePlayerStore.getState().next();
    expect(usePlayerStore.getState().currentTrack?.id).toBe(TRACK_2.id);

    // When position > 3000ms, previous() seeks to 0 instead of switching tracks
    usePlayerStore.setState({ positionMs: 5000 });
    await usePlayerStore.getState().previous();
    expect(audioService.seekTo).toHaveBeenCalledWith(0);
    expect(usePlayerStore.getState().currentTrack?.id).toBe(TRACK_2.id);

    // When position <= 3000ms, previous() jumps back to TRACK_1
    usePlayerStore.setState({ positionMs: 1000 });
    await usePlayerStore.getState().previous();
    expect(usePlayerStore.getState().currentTrack?.id).toBe(TRACK_1.id);

    // Repeat mode cycles off -> all -> one -> off
    expect(usePlayerStore.getState().repeatMode).toBe('off');
    usePlayerStore.getState().cycleRepeatMode();
    expect(usePlayerStore.getState().repeatMode).toBe('all');
    usePlayerStore.getState().cycleRepeatMode();
    expect(usePlayerStore.getState().repeatMode).toBe('one');
    usePlayerStore.getState().cycleRepeatMode();
    expect(usePlayerStore.getState().repeatMode).toBe('off');
  });

  it('wraps around queue on next when repeatMode is all', async () => {
    await usePlayerStore.getState().playTrack(TRACK_2, [TRACK_1, TRACK_2], 'Loop');
    usePlayerStore.getState().cycleRepeatMode(); // 'all'

    await usePlayerStore.getState().next();
    expect(usePlayerStore.getState().currentTrack?.id).toBe(TRACK_1.id);
  });

  it('blocks non-downloaded remote streams in offlineOnly mode while allowing local tracks', async () => {
    useSettingsStore.setState({
      settings: { ...db.DEFAULT_SETTINGS, offlineOnly: true },
    });

    await usePlayerStore.getState().playTrack(TRACK_1, [TRACK_1]);
    expect(usePlayerStore.getState().isPlaying).toBe(false);
    expect(usePlayerStore.getState().playbackError).toMatch(/offline/i);
    expect(audioService.loadAndPlay).not.toHaveBeenCalled();

    // Local device track plays cleanly in offlineOnly mode
    await usePlayerStore.getState().playTrack(TRACK_LOCAL, [TRACK_LOCAL]);
    expect(usePlayerStore.getState().isPlaying).toBe(true);
    expect(usePlayerStore.getState().playbackError).toBeNull();
    expect(audioService.loadAndPlay).toHaveBeenCalledWith(TRACK_LOCAL.localUri, TRACK_LOCAL);
  });

  it('performs optimistic liked songs toggle and playlist add/remove', async () => {
    const likedPromise = useLibraryStore.getState().toggleLike(TRACK_1);
    // Immediately updated optimistically before promise settles
    expect(useLibraryStore.getState().likedTrackIds).toContain(TRACK_1.id);
    expect(await likedPromise).toBe(true);

    await useLibraryStore.getState().toggleLike(TRACK_1);
    expect(useLibraryStore.getState().likedTrackIds).not.toContain(TRACK_1.id);

    const pl = await useLibraryStore.getState().createPlaylist('Roadtrip', 'CC tunes');
    await useLibraryStore.getState().addTrackToPlaylist(pl.id, TRACK_2);
    expect(
      useLibraryStore.getState().playlists.find((p) => p.id === pl.id)?.trackIds
    ).toEqual([TRACK_2.id]);

    await useLibraryStore.getState().removeTrackFromPlaylist(pl.id, TRACK_2.id);
    expect(
      useLibraryStore.getState().playlists.find((p) => p.id === pl.id)?.trackIds
    ).toEqual([]);
  });

  it('rolls back optimistic like toggle if SQLite persistence fails', async () => {
    const spy = jest.spyOn(db, 'setTrackLikedDb').mockRejectedValueOnce(new Error('SQLite full'));

    await expect(useLibraryStore.getState().toggleLike(TRACK_1)).rejects.toThrow('SQLite full');
    expect(useLibraryStore.getState().likedTrackIds).not.toContain(TRACK_1.id);
    spy.mockRestore();
  });

  it('supports end-of-track sleep timer and track color updates', () => {
    usePlayerStore.getState().setSleepTimer(15);
    expect(usePlayerStore.getState().sleepTimerMode).toBe('duration');
    expect(usePlayerStore.getState().sleepTimerEndsAt).not.toBeNull();

    usePlayerStore.getState().setSleepTimerEndOfTrack();
    expect(usePlayerStore.getState().sleepTimerMode).toBe('end_of_track');
    expect(usePlayerStore.getState().sleepTimerEndsAt).toBeNull();

    usePlayerStore.getState().setSleepTimer(null);
    expect(usePlayerStore.getState().sleepTimerMode).toBe('off');

    usePlayerStore.setState({ currentTrack: TRACK_1, queue: [TRACK_1, TRACK_2] });
    usePlayerStore.getState().updateTrackColor(TRACK_1.id, '#123456');
    expect(usePlayerStore.getState().currentTrack?.dominantColor).toBe('#123456');
    expect(usePlayerStore.getState().queue[0]?.dominantColor).toBe('#123456');
  });

  it('prevents playTrack race conditions and resumes at 0:00 without reloading loaded tracks', async () => {
    let resolveSlow!: (uri: string | null) => void;

    // Force TRACK_1 without streamUrl so resolvePlayableUri awaits provider.getStreamUrl
    const slowTrack: Track = {
      ...TRACK_1,
      id: 'archive:slow-track',
      sourceId: 'archive',
      sourceTrackId: 'slow-track',
      streamUrl: undefined,
    };
    const spy = jest.spyOn(archiveSourceProvider, 'getStreamUrl').mockImplementationOnce(
      () =>
        new Promise<string | null>((resolve) => {
          resolveSlow = resolve;
        })
    );

    const firstPlay = usePlayerStore.getState().playTrack(slowTrack, [slowTrack, TRACK_2]);
    const secondPlay = usePlayerStore.getState().playTrack(TRACK_2, [slowTrack, TRACK_2]);

    await secondPlay;
    resolveSlow('https://archive.org/download/slow/song.mp3');
    await firstPlay;

    // Newer playTrack (TRACK_2) must win and slowTrack must not overwrite it
    expect(usePlayerStore.getState().currentTrack?.id).toBe(TRACK_2.id);
    expect(audioService.loadAndPlay).toHaveBeenCalledTimes(1);
    expect(audioService.loadAndPlay).toHaveBeenCalledWith(TRACK_2.streamUrl, TRACK_2);
    spy.mockRestore();

    // Pause right at positionMs = 0 and resume -> should call play(), NOT loadAndPlay()
    await usePlayerStore.getState().togglePlayPause();
    expect(usePlayerStore.getState().isPlaying).toBe(false);
    expect(usePlayerStore.getState().positionMs).toBe(0);
    await usePlayerStore.getState().togglePlayPause();
    expect(audioService.play).toHaveBeenCalledTimes(1);
    expect(audioService.loadAndPlay).toHaveBeenCalledTimes(1);
  });

  it('does not wrap previous() on index 0 when repeatMode is off and tracks shuffle history', async () => {
    await usePlayerStore.getState().playTrack(TRACK_1, [TRACK_1, TRACK_2]);
    await usePlayerStore.getState().previous();
    expect(usePlayerStore.getState().currentTrack?.id).toBe(TRACK_1.id);
    expect(audioService.seekTo).toHaveBeenCalledWith(0);

    // Shuffle history unwinds back on previous()
    usePlayerStore.getState().toggleShuffle();
    await usePlayerStore.getState().next();
    expect(usePlayerStore.getState().currentTrack?.id).toBe(TRACK_2.id);
    await usePlayerStore.getState().previous();
    expect(usePlayerStore.getState().currentTrack?.id).toBe(TRACK_1.id);
  });

  it('persists hidden tracks, artist follows, and increments playCountsByTrackId', async () => {
    await useLibraryStore.getState().hideTrack(TRACK_1.id);
    expect(useLibraryStore.getState().hiddenTrackIds).toContain(TRACK_1.id);
    await useLibraryStore.getState().unhideTrack(TRACK_1.id);
    expect(useLibraryStore.getState().hiddenTrackIds).not.toContain(TRACK_1.id);

    expect(await useLibraryStore.getState().toggleFollowArtist('Artist A')).toBe(true);
    expect(useLibraryStore.getState().followedArtists).toContain('Artist A');
    expect(await useLibraryStore.getState().toggleFollowArtist('Artist A')).toBe(false);
    expect(useLibraryStore.getState().followedArtists).not.toContain('Artist A');

    await useLibraryStore.getState().recordPlayed(TRACK_1);
    await useLibraryStore.getState().recordPlayed(TRACK_1);
    expect(useLibraryStore.getState().playCountsByTrackId[TRACK_1.id]).toBe(2);
  });

  it('autoplays a similar unseen track at queue end when autoplaySimilar is enabled', async () => {
    const SIMILAR_TRACK: Track = {
      id: 'audius:t-sim',
      sourceId: 'audius',
      sourceTrackId: 't-sim',
      title: 'Track One Acoustic',
      artist: 'Artist A',
      durationMs: 190000,
      streamUrl: 'https://example.com/sim.mp3',
      isDownloadable: true,
    };

    useLibraryStore.setState((state) => ({
      tracksById: {
        ...state.tracksById,
        [SIMILAR_TRACK.id]: SIMILAR_TRACK,
      },
    }));

    await usePlayerStore.getState().playTrack(TRACK_1, [TRACK_1], 'Single Play');
    await usePlayerStore.getState().next();
    expect(usePlayerStore.getState().currentTrack?.id).toBe(SIMILAR_TRACK.id);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([
      TRACK_1.id,
      SIMILAR_TRACK.id,
    ]);

    // When autoplaySimilar is disabled, next() pauses at end of queue without adding tracks
    useSettingsStore.setState({
      settings: { ...db.DEFAULT_SETTINGS, autoplaySimilar: false },
    });
    await usePlayerStore.getState().playTrack(TRACK_1, [TRACK_1], 'Stop At End');
    await usePlayerStore.getState().next();
    expect(usePlayerStore.getState().isPlaying).toBe(false);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([TRACK_1.id]);
  });

  it('does not auto-trigger OS folder scan dialog during hydrate on web/desktop', async () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const rescanSpy = jest.fn(async () => ({ count: 0 }));
    const prevRescan = useLibraryStore.getState().rescanDeviceMusic;
    useLibraryStore.setState({ rescanDeviceMusic: rescanSpy });
    useSettingsStore.setState({
      settings: { ...db.DEFAULT_SETTINGS, offlineOnly: true },
    });

    try {
      await useLibraryStore.getState().hydrate();
      expect(rescanSpy).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
      useLibraryStore.setState({ rescanDeviceMusic: prevRescan });
    }
  });
});
