import { useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { PlaylistFormModal } from '@/components/PlaylistModal';
import { DesktopPlayerBar } from '@/components/desktop/DesktopPlayerBar';
import { DesktopRightPanel } from '@/components/desktop/DesktopRightPanel';
import { DesktopSidebar } from '@/components/desktop/DesktopSidebar';
import { DesktopTopBar } from '@/components/desktop/DesktopTopBar';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';

interface DesktopShellProps {
  children: React.ReactNode;
}

export function DesktopShell({ children }: DesktopShellProps) {
  const router = useRouter();
  const createPlaylistOpen = useDesktopUiStore((s) => s.createPlaylistOpen);
  const setCreatePlaylistOpen = useDesktopUiStore((s) => s.setCreatePlaylistOpen);

  return (
    <View style={styles.root}>
      <View style={styles.workspaceRow}>
        <DesktopSidebar />

        <View style={styles.centerColumn}>
          <DesktopTopBar />
          <View style={styles.pageContent}>{children}</View>
        </View>

        <DesktopRightPanel />
      </View>

      <DesktopPlayerBar />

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
  },
  centerColumn: {
    flex: 1,
    minWidth: 0,
    backgroundColor: '#121212',
  },
  pageContent: {
    flex: 1,
    minHeight: 0,
  },
});
