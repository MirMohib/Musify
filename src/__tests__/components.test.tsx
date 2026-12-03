import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppEntranceLoader } from '@/components/AppEntranceLoader';
import { AppUpdateBanner } from '@/components/AppUpdateBanner';
import { MiniPlayer } from '@/components/MiniPlayer';
import { PlaylistCollageArtwork } from '@/components/PlaylistCollageArtwork';
import { AddToPlaylistModal } from '@/components/PlaylistModal';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { ProfileDrawer } from '@/components/ProfileDrawer';
import { SleepTimerSheet } from '@/components/SleepTimerSheet';
import { SongTile } from '@/components/SongTile';
import { DesktopRightPanel } from '@/components/desktop/DesktopRightPanel';
import { DesktopSidebar } from '@/components/desktop/DesktopSidebar';
import { DesktopTopBar } from '@/components/desktop/DesktopTopBar';
import { DesktopTrackTable } from '@/components/desktop/DesktopTrackTable';
import { useAppUpdateStore } from '@/store/useAppUpdateStore';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-file-system', () => ({
  Directory: jest.fn(),
  File: jest.fn(),
  Paths: { document: 'file:///docs' },
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
  usePathname: () => '/',
}));

jest.mock('expo-image', () => {
  const RN = jest.requireActual('react-native');
  return { Image: RN.View };
});

jest.mock('expo-linear-gradient', () => {
  const RN = jest.requireActual('react-native');
  return { LinearGradient: RN.View };
});

jest.mock('@expo/vector-icons', () => {
  const mockReact = jest.requireActual('react');
  const RN = jest.requireActual('react-native');
  return {
    Ionicons: ({ name }: { name: string }) => mockReact.createElement(RN.Text, null, name),
  };
});

const SAMPLE_TRACK: Track = {
  id: 'archive:sample-1',
  sourceId: 'archive',
  sourceTrackId: 'sample-1',
  title: 'Solar Echoes',
  artist: 'Stellardrone',
  album: 'Light Years',
  durationMs: 185000,
  isDownloadable: true,
};

const TEST_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

describe('UI components', () => {
  beforeEach(() => {
    useDownloadStore.setState({ downloads: {}, totalBytesUsed: 0 });
    usePlayerStore.setState({
      currentTrack: SAMPLE_TRACK,
      isPlaying: false,
      positionMs: 30000,
      durationMs: 185000,
      activeDeviceName: 'This Phone',
    });
    useDesktopUiStore.setState({
      sidebarCollapsed: false,
      compactLibrary: false,
      sidebarFilter: 'all',
      rightPanelOpen: true,
      rightPanelTab: 'now-playing',
      desktopSearchQuery: '',
    });
  });

  it('renders SongTile with download button and handles press', async () => {
    const onPress = jest.fn();
    const { getByText, getByLabelText } = await render(
      <SongTile track={SAMPLE_TRACK} showSourceBadge onPress={onPress} />
    );

    expect(getByText('Solar Echoes')).toBeTruthy();
    expect(getByText(/Stellardrone/)).toBeTruthy();
    expect(getByLabelText('Download track')).toBeTruthy();

    await fireEvent.press(getByLabelText('Play Solar Echoes by Stellardrone'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders MiniPlayer when currentTrack is set and hides when null', async () => {
    const { getByText, getByLabelText, rerender, queryByText } = await render(
      <SafeAreaProvider initialMetrics={TEST_METRICS}>
        <MiniPlayer />
      </SafeAreaProvider>
    );
    expect(getByText('Solar Echoes')).toBeTruthy();
    expect(getByText('Stellardrone')).toBeTruthy();
    expect(getByLabelText('Save to library or playlist')).toBeTruthy();
    expect(getByLabelText('Next track')).toBeTruthy();

    await act(async () => {
      usePlayerStore.setState({ currentTrack: null });
    });
    await rerender(
      <SafeAreaProvider initialMetrics={TEST_METRICS}>
        <MiniPlayer />
      </SafeAreaProvider>
    );
    expect(queryByText('Solar Echoes')).toBeNull();
  });

  it('renders Saved in bottom sheet with Liked Songs and playlists', async () => {
    useLibraryStore.setState({
      likedTrackIds: [SAMPLE_TRACK.id],
      playlists: [
        {
          id: 'pl-1',
          name: 'Night Vibes',
          owner: 'You',
          trackIds: [],
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    });

    const { getByText } = await render(
      <SafeAreaProvider initialMetrics={TEST_METRICS}>
        <AddToPlaylistModal visible track={SAMPLE_TRACK} onClose={jest.fn()} />
      </SafeAreaProvider>
    );

    expect(getByText('Saved in')).toBeTruthy();
    expect(getByText('New playlist')).toBeTruthy();
    expect(getByText('Liked Songs')).toBeTruthy();
    expect(getByText('Night Vibes')).toBeTruthy();
  });

  it('renders SleepTimerSheet options including End of track', async () => {
    const onClose = jest.fn();
    usePlayerStore.setState({ sleepTimerMode: 'off', sleepTimerEndsAt: null });

    const { getByText } = await render(
      <SafeAreaProvider initialMetrics={TEST_METRICS}>
        <SleepTimerSheet visible onClose={onClose} />
      </SafeAreaProvider>
    );

    expect(getByText('Sleep timer')).toBeTruthy();
    expect(getByText('5 minutes')).toBeTruthy();
    expect(getByText('End of track')).toBeTruthy();

    await fireEvent.press(getByText('End of track'));
    expect(usePlayerStore.getState().sleepTimerMode).toBe('end_of_track');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders ProfileAvatar with initials fallback when no custom avatarUri is set', async () => {
    const onPress = jest.fn();
    useSettingsStore.setState((state) => ({
      profile: { ...state.profile, name: 'Mohib Ali', avatarUri: undefined },
    }));

    const { getByText, getByLabelText } = await render(
      <ProfileAvatar size={40} onPress={onPress} />
    );
    const btn = getByLabelText('Open profile menu');
    expect(btn).toBeTruthy();
    expect(getByText('MA')).toBeTruthy();

    await fireEvent.press(btn);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders AppEntranceLoader with status text and triggers onFinishExit when ready', async () => {
    jest.useFakeTimers();
    try {
      const onFinishExit = jest.fn();
      const { getByText, getByLabelText, rerender } = await render(
        <AppEntranceLoader
          isReady={false}
          statusText="Loading music library..."
          onFinishExit={onFinishExit}
        />
      );

      expect(getByLabelText('Loading Musify')).toBeTruthy();
      expect(getByText('Musify')).toBeTruthy();
      expect(getByText('Loading music library...')).toBeTruthy();
      expect(onFinishExit).not.toHaveBeenCalled();

      await rerender(
        <AppEntranceLoader
          isReady
          statusText="Ready"
          onFinishExit={onFinishExit}
        />
      );

      await act(async () => {
        jest.advanceTimersByTime(450);
      });

      expect(onFinishExit).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('renders ProfileDrawer with MirMohib developer credit at bottom', async () => {
    useSettingsStore.setState({ isProfileDrawerOpen: true });

    const { getByText } = await render(
      <SafeAreaProvider initialMetrics={TEST_METRICS}>
        <ProfileDrawer />
      </SafeAreaProvider>
    );

    expect(getByText('Settings and privacy')).toBeTruthy();
    expect(getByText('Developed by MirMohib')).toBeTruthy();
  });

  it('renders AppUpdateBanner when an update is available and handles Later / Update Now', async () => {
    useAppUpdateStore.getState().reset();
    const { queryByText, rerender, getByText, getByTestId } = await render(
      <SafeAreaProvider initialMetrics={TEST_METRICS}>
        <AppUpdateBanner />
      </SafeAreaProvider>
    );
    expect(queryByText('Update Available')).toBeNull();

    const applySpy = jest.fn(async () => ({
      status: 'ready' as const,
      applied: true,
      updateId: 'ota-1',
      message: 'Update downloaded. Restarting Musify...',
    }));

    await act(async () => {
      useAppUpdateStore.setState({
        bannerVisible: true,
        status: 'available',
        statusMessage: 'A new version of Musify is ready.',
        applyUpdate: applySpy,
      });
    });

    await rerender(
      <SafeAreaProvider initialMetrics={TEST_METRICS}>
        <AppUpdateBanner />
      </SafeAreaProvider>
    );

    expect(getByText('Update Available')).toBeTruthy();
    expect(getByText('A new version of Musify is ready.')).toBeTruthy();

    await fireEvent.press(getByTestId('ota-apply-button'));
    expect(applySpy).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId('ota-dismiss-button'));
    expect(useAppUpdateStore.getState().bannerVisible).toBe(false);
    expect(useAppUpdateStore.getState().dismissed).toBe(true);
  });

  it('renders PlayingEqualizer in active SongTile and 2x2 PlaylistCollageArtwork for 4+ covers', async () => {
    usePlayerStore.setState({ isPlaying: true });
    const { getByLabelText, rerender } = await render(
      <SongTile track={SAMPLE_TRACK} isActive onPress={jest.fn()} />
    );
    expect(getByLabelText('Currently playing')).toBeTruthy();

    await act(async () => {
      usePlayerStore.setState({ isPlaying: false });
    });
    await rerender(<SongTile track={SAMPLE_TRACK} isActive onPress={jest.fn()} />);
    expect(getByLabelText('Paused track')).toBeTruthy();

    const collageTracks: Track[] = [1, 2, 3, 4].map((n) => ({
      ...SAMPLE_TRACK,
      id: `audius:c${n}`,
      artworkUrl: `https://example.com/art-${n}.jpg`,
    }));

    const { toJSON } = await render(
      <PlaylistCollageArtwork tracks={collageTracks} size={64} />
    );
    expect(toJSON()).toBeTruthy();
  });

  it('renders minimal DesktopTopBar search pill and toggles DesktopSidebar between Your Library and icon rail', async () => {
    const { getByPlaceholderText, getByLabelText } = await render(<DesktopTopBar />);
    const searchInput = getByPlaceholderText('What do you want to play?');
    expect(searchInput).toBeTruthy();
    expect(getByLabelText('Home')).toBeTruthy();

    await fireEvent.changeText(searchInput, 'Kaavish');
    expect(useDesktopUiStore.getState().desktopSearchQuery).toBe('Kaavish');

    const sidebar = await render(<DesktopSidebar />);
    expect(sidebar.getByText('Your Library')).toBeTruthy();

    await fireEvent.press(sidebar.getByLabelText('Collapse Your Library'));
    expect(useDesktopUiStore.getState().sidebarCollapsed).toBe(true);

    await sidebar.rerender(<DesktopSidebar />);
    expect(sidebar.queryByText('Your Library')).toBeNull();
    expect(sidebar.getByLabelText('Expand Your Library')).toBeTruthy();
  });

  it('renders DesktopTrackTable and DesktopRightPanel collapse handle cleanly', async () => {
    const onPlayTrack = jest.fn();
    const otherTrack: Track = {
      ...SAMPLE_TRACK,
      id: 'archive:sample-2',
      title: 'Ishq Hularey',
      artist: 'Zain Zohaib',
      album: 'Ishq Hularey Single',
    };

    const table = await render(
      <DesktopTrackTable
        tracks={[SAMPLE_TRACK, otherTrack]}
        contextTitle="Liked Songs"
        onPlayTrack={onPlayTrack}
      />
    );
    expect(table.getByText('#')).toBeTruthy();
    expect(table.getByText('Title')).toBeTruthy();
    expect(table.getByText('Album')).toBeTruthy();
    expect(table.getByText('Ishq Hularey')).toBeTruthy();

    await fireEvent.press(table.getByLabelText('Play Ishq Hularey by Zain Zohaib'));
    expect(onPlayTrack).toHaveBeenCalledWith(otherTrack, 1);

    const panel = await render(<DesktopRightPanel />);
    await fireEvent.press(panel.getByLabelText('Hide Now Playing view'));
    expect(useDesktopUiStore.getState().rightPanelOpen).toBe(false);

    await panel.rerender(<DesktopRightPanel />);
    expect(panel.getByLabelText('Show Now Playing panel')).toBeTruthy();
  });
});
