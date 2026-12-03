import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { PlaylistFormModal } from '@/components/PlaylistModal';
import { DesktopCommandPalette } from '@/components/desktop/DesktopCommandPalette';
import { DesktopPlayerBar } from '@/components/desktop/DesktopPlayerBar';
import { DesktopRightPanel } from '@/components/desktop/DesktopRightPanel';
import { DesktopSidebar } from '@/components/desktop/DesktopSidebar';
import { DesktopTopBar } from '@/components/desktop/DesktopTopBar';
import { FontFamily, Palette } from '@/constants/theme';
import { useAuthStore } from '@/store/useAuthStore';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useLibraryStore } from '@/store/useLibraryStore';

const DESKTOP_GLOBAL_CSS = `
::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.22);
  border-radius: 0px;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.42);
}
[role="button"] {
  cursor: pointer;
}
.musify-drag-region {
  -webkit-app-region: drag;
}
.musify-no-drag {
  -webkit-app-region: no-drag;
}
input,
textarea,
input:focus,
textarea:focus,
input:focus-visible,
textarea:focus-visible {
  outline: none !important;
  box-shadow: none !important;
}
*:focus,
*:focus-visible,
[role="button"]:focus,
[role="button"]:focus-visible,
[tabindex]:focus,
[tabindex]:focus-visible {
  outline: none !important;
  -webkit-tap-highlight-color: transparent;
}
`;

interface DesktopShellProps {
  children: React.ReactNode;
}

export function DesktopShell({ children }: DesktopShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isCanvasPlayer = pathname === '/player';

  const createPlaylistOpen = useDesktopUiStore((s) => s.createPlaylistOpen);
  const setCreatePlaylistOpen = useDesktopUiStore((s) => s.setCreatePlaylistOpen);
  const profileMenuOpen = useDesktopUiStore((s) => s.profileMenuOpen);
  const appMenuOpen = useDesktopUiStore((s) => s.appMenuOpen);
  const closeTransientMenus = useDesktopUiStore((s) => s.closeTransientMenus);
  const toggleSidebarCollapsed = useDesktopUiStore((s) => s.toggleSidebarCollapsed);
  const sidebarCollapsed = useDesktopUiStore((s) => s.sidebarCollapsed);
  const toggleRightPanel = useDesktopUiStore((s) => s.toggleRightPanel);
  const rightPanelOpen = useDesktopUiStore((s) => s.rightPanelOpen);
  const setCommandPaletteOpen = useDesktopUiStore((s) => s.setCommandPaletteOpen);

  const authUser = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const importLocalMusic = useLibraryStore((s) => s.importLocalMusic);
  const rescanDeviceMusic = useLibraryStore((s) => s.rescanDeviceMusic);

  const isWinElectron =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.electronAPI?.platform === 'win32';

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const styleId = 'musify-desktop-scrollbar-style';
    const existing = document.getElementById(styleId);
    if (existing) {
      existing.textContent = DESKTOP_GLOBAL_CSS;
      return;
    }
    const tag = document.createElement('style');
    tag.id = styleId;
    tag.textContent = DESKTOP_GLOBAL_CSS;
    document.head.appendChild(tag);
  }, []);

  const navigateFromMenu = (route: string) => {
    closeTransientMenus();
    router.push(route as never);
  };

  return (
    <View style={styles.root}>
      <DesktopTopBar />

      <View style={styles.workspaceRow}>
        {!isCanvasPlayer && <DesktopSidebar />}

        <View style={styles.centerIsland}>
          <View style={styles.pageContent}>{children}</View>
        </View>

        {!isCanvasPlayer && <DesktopRightPanel />}
      </View>

      <DesktopPlayerBar />

      {/* Click-outside backdrop + Spotify-style floating menus */}
      {(profileMenuOpen || appMenuOpen) && (
        <View style={styles.menuLayer} pointerEvents="box-none">
          <Pressable style={styles.menuBackdrop} onPress={closeTransientMenus} />

          {profileMenuOpen && (
            <View
              style={[
                styles.dropdownCard,
                styles.profileDropdownPos,
                isWinElectron && { right: 148 },
              ]}
            >
              <Pressable
                onPress={() => navigateFromMenu(authUser ? '/profile' : '/auth')}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>
                  {authUser ? 'Account' : 'Sign in / Cloud Sync'}
                </Text>
                <Ionicons name="open-outline" size={15} color="#B3B3B3" />
              </Pressable>

              <Pressable
                onPress={() => navigateFromMenu('/profile')}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>Profile</Text>
              </Pressable>

              <Pressable
                onPress={() => navigateFromMenu('/recents')}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>Recents</Text>
              </Pressable>

              <Pressable
                onPress={() => navigateFromMenu('/stats')}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>Listening Recap</Text>
              </Pressable>

              <Pressable
                onPress={() => navigateFromMenu('/downloads')}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>Downloads</Text>
              </Pressable>

              <Pressable
                onPress={() => navigateFromMenu('/settings')}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>Settings</Text>
              </Pressable>

              <View style={styles.dropdownDivider} />

              {authUser ? (
                <Pressable
                  onPress={() => {
                    closeTransientMenus();
                    Alert.alert(
                      'Log out',
                      `Sign out of ${authUser.email}? Downloaded and local music stays on this computer.`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Log out',
                          style: 'destructive',
                          onPress: () => void signOut(),
                        },
                      ]
                    );
                  }}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.dropdownItem,
                    hovered && styles.dropdownItemHover,
                  ]}
                >
                  <Text style={styles.dropdownText}>Log out</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => navigateFromMenu('/auth')}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.dropdownItem,
                    hovered && styles.dropdownItemHover,
                  ]}
                >
                  <Text style={styles.dropdownText}>Log in</Text>
                </Pressable>
              )}

              <View style={styles.dropdownDivider} />

              <View style={styles.updatesSection}>
                <Text style={styles.updatesHeading}>Your Updates</Text>
                <Text style={styles.updatesSub}>You&apos;re all caught up</Text>
              </View>
            </View>
          )}

          {appMenuOpen && (
            <View style={[styles.dropdownCard, styles.appDropdownPos]}>
              <Pressable
                onPress={() => {
                  closeTransientMenus();
                  setCreatePlaylistOpen(true);
                }}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>New Playlist</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  closeTransientMenus();
                  void importLocalMusic();
                }}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>Import Audio Files...</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  closeTransientMenus();
                  void rescanDeviceMusic(true);
                }}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>Scan Music Folder...</Text>
              </Pressable>

              <View style={styles.dropdownDivider} />

              <Pressable
                onPress={() => {
                  closeTransientMenus();
                  toggleSidebarCollapsed();
                }}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>
                  {sidebarCollapsed ? 'Expand Your Library' : 'Collapse Your Library'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  closeTransientMenus();
                  toggleRightPanel('now-playing');
                }}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>
                  {rightPanelOpen ? 'Hide Now Playing View' : 'Show Now Playing View'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  closeTransientMenus();
                  setCommandPaletteOpen(true);
                }}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>Quick Search</Text>
                <Text style={styles.shortcutHint}>Ctrl+K</Text>
              </Pressable>

              <View style={styles.dropdownDivider} />

              <Pressable
                onPress={() => navigateFromMenu('/settings')}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.dropdownItem,
                  hovered && styles.dropdownItemHover,
                ]}
              >
                <Text style={styles.dropdownText}>Settings</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}

      <DesktopCommandPalette />

      <PlaylistFormModal
        visible={createPlaylistOpen}
        onClose={() => setCreatePlaylistOpen(false)}
        onCreated={(pl) => router.push(`/playlist/${encodeURIComponent(pl.id)}`)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  workspaceRow: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 0,
    paddingHorizontal: 8,
    gap: 8,
  },
  centerIsland: {
    flex: 1,
    minWidth: 0,
    backgroundColor: '#121212',
    borderRadius: 8,
    overflow: 'hidden',
  },
  pageContent: {
    flex: 1,
    minHeight: 0,
  },
  menuLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 120,
  },
  menuBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  dropdownCard: {
    position: 'absolute',
    width: 224,
    backgroundColor: '#282828',
    borderRadius: 4,
    padding: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 16,
  },
  profileDropdownPos: {
    top: 54,
    right: 16,
  },
  appDropdownPos: {
    top: 54,
    left: 12,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 2,
  },
  dropdownItemHover: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  dropdownText: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: Palette.white,
  },
  shortcutHint: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#A7A7A7',
  },
  dropdownDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginVertical: 4,
  },
  updatesSection: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  updatesHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Palette.white,
  },
  updatesSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#9E9E9E',
    textAlign: 'center',
    paddingVertical: 4,
  },
});
