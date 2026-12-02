import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { PlaylistFormModal } from '@/components/PlaylistModal';
import { DesktopCommandPalette } from '@/components/desktop/DesktopCommandPalette';
import { DesktopPlayerBar } from '@/components/desktop/DesktopPlayerBar';
import { DesktopRightPanel } from '@/components/desktop/DesktopRightPanel';
import { DesktopSidebar } from '@/components/desktop/DesktopSidebar';
import { DesktopTopBar } from '@/components/desktop/DesktopTopBar';
import { Radii } from '@/constants/theme';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';

const DESKTOP_GLOBAL_CSS = `
::-webkit-scrollbar {
  width: 7px;
  height: 7px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.16);
  border-radius: 999px;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.3);
}
[role="button"] {
  cursor: pointer;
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
`;

interface DesktopShellProps {
  children: React.ReactNode;
}

export function DesktopShell({ children }: DesktopShellProps) {
  const router = useRouter();
  const createPlaylistOpen = useDesktopUiStore((s) => s.createPlaylistOpen);
  const setCreatePlaylistOpen = useDesktopUiStore((s) => s.setCreatePlaylistOpen);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const styleId = 'musify-desktop-scrollbar-style';
    if (document.getElementById(styleId)) return;
    const tag = document.createElement('style');
    tag.id = styleId;
    tag.textContent = DESKTOP_GLOBAL_CSS;
    document.head.appendChild(tag);
  }, []);

  return (
    <View style={styles.root}>
      <View style={styles.workspaceRow}>
        <DesktopSidebar />

        <View style={styles.centerIsland}>
          <DesktopTopBar />
          <View style={styles.pageContent}>{children}</View>
        </View>

        <DesktopRightPanel />
      </View>

      <DesktopPlayerBar />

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
    backgroundColor: '#050507',
    paddingTop: 8,
    paddingHorizontal: 8,
    paddingBottom: 8,
    gap: 8,
  },
  workspaceRow: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 0,
    gap: 8,
  },
  centerIsland: {
    flex: 1,
    minWidth: 0,
    backgroundColor: '#101014',
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    overflow: 'hidden',
  },
  pageContent: {
    flex: 1,
    minHeight: 0,
  },
});
