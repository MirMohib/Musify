import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { BottomSheetModal } from '@/components/BottomSheetModal';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useAppTheme } from '@/store/useSettingsStore';
import type { Playlist, Track } from '@/types/music';

interface PlaylistFormModalProps {
  visible: boolean;
  initialPlaylist?: Playlist | null;
  onClose: () => void;
  onCreated?: (playlist: Playlist) => void;
}

function PlaylistFormInner({
  initialPlaylist,
  onClose,
  onCreated,
}: Omit<PlaylistFormModalProps, 'visible'>) {
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const updatePlaylist = useLibraryStore((s) => s.updatePlaylist);
  const [name, setName] = useState(initialPlaylist?.name ?? '');
  const [description, setDescription] = useState(initialPlaylist?.description ?? '');

  const handleSave = async () => {
    if (!name.trim()) return;
    if (initialPlaylist) {
      await updatePlaylist(initialPlaylist.id, name, description);
    } else {
      const created = await createPlaylist(name, description);
      onCreated?.(created);
    }
    onClose();
  };

  return (
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Pressable
        onPress={(e) => e.stopPropagation()}
        style={[
          styles.card,
          { backgroundColor: isDesktop ? '#282828' : theme.surfaceElevated },
        ]}
      >
        <View style={styles.cardTopRow}>
          <Text
            style={[
              styles.heading,
              { color: isDesktop ? Palette.white : theme.text },
            ]}
          >
            {initialPlaylist ? 'Edit details' : 'Create playlist'}
          </Text>
          <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close dialog">
            <Ionicons name="close" size={20} color="#B3B3B3" />
          </Pressable>
        </View>

        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="My Playlist"
          placeholderTextColor={isDesktop ? '#8E8E8E' : theme.textMuted}
          autoFocus
          style={[
            styles.input,
            {
              color: isDesktop ? Palette.white : theme.text,
              backgroundColor: isDesktop ? '#3E3E3E' : theme.surfaceInput,
            },
          ]}
        />

        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Add an optional description"
          placeholderTextColor={isDesktop ? '#8E8E8E' : theme.textMuted}
          style={[
            styles.input,
            {
              color: isDesktop ? Palette.white : theme.text,
              backgroundColor: isDesktop ? '#3E3E3E' : theme.surfaceInput,
              marginTop: Spacing.sm,
            },
          ]}
        />

        <View style={styles.btnRow}>
          <Pressable onPress={onClose} style={styles.cancelBtn}>
            <Text style={[styles.cancelText, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}>
              Cancel
            </Text>
          </Pressable>
          <Pressable
            onPress={() => void handleSave()}
            style={[
              styles.saveBtn,
              isDesktop && { backgroundColor: Palette.white },
              !name.trim() && { opacity: 0.45 },
            ]}
          >
            <Text style={styles.saveText}>{initialPlaylist ? 'Save' : 'Create'}</Text>
          </Pressable>
        </View>
      </Pressable>
    </Pressable>
  );
}

export function PlaylistFormModal({
  visible,
  initialPlaylist,
  onClose,
  onCreated,
}: PlaylistFormModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible && (
        <PlaylistFormInner
          key={initialPlaylist?.id ?? 'new'}
          initialPlaylist={initialPlaylist}
          onClose={onClose}
          onCreated={onCreated}
        />
      )}
    </Modal>
  );
}

interface AddToPlaylistModalProps {
  visible: boolean;
  track: Track | null;
  onClose: () => void;
}

export function AddToPlaylistModal({ visible, track, onClose }: AddToPlaylistModalProps) {
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();
  const tracksById = useLibraryStore((s) => s.tracksById);
  const playlists = useLibraryStore((s) => s.playlists);
  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const addTrackToPlaylist = useLibraryStore((s) => s.addTrackToPlaylist);
  const removeTrackFromPlaylist = useLibraryStore((s) => s.removeTrackFromPlaylist);
  const [showCreate, setShowCreate] = useState(false);

  if (!track) return null;

  const isLiked = likedTrackIds.includes(track.id);

  return (
    <BottomSheetModal visible={visible} onClose={onClose} maxHeight="72%">
      <View
        style={[
          styles.sheetHeader,
          { borderBottomColor: isDesktop ? 'rgba(255,255,255,0.1)' : theme.border },
        ]}
      >
        <Text style={[styles.sheetTitle, { color: isDesktop ? Palette.white : theme.text }]}>
          {isDesktop ? 'Add to playlist' : 'Saved in'}
        </Text>
        <View style={styles.sheetHeaderActions}>
          <Pressable onPress={() => setShowCreate(true)} hitSlop={10}>
            <Text style={styles.newPlaylistText}>
              {isDesktop ? '+ New playlist' : 'New playlist'}
            </Text>
          </Pressable>
          {isDesktop && (
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close">
              <Ionicons name="close" size={20} color="#B3B3B3" />
            </Pressable>
          )}
        </View>
      </View>

      <FlatList
        data={playlists}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <Pressable
            onPress={() => toggleLike(track).catch(() => {})}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.playlistRow,
              hovered && styles.playlistRowHover,
              pressed && { opacity: 0.72 },
            ]}
          >
            <LinearGradient
              colors={[Palette.likedGradientStart, Palette.likedGradientEnd]}
              style={styles.likedIconBox}
            >
              <Ionicons name="heart" size={20} color="#FFFFFF" />
            </LinearGradient>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.plName, { color: isDesktop ? Palette.white : theme.text }]}>
                Liked Songs
              </Text>
              <Text style={[styles.plCount, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}>
                {likedTrackIds.length} {likedTrackIds.length === 1 ? 'song' : 'songs'}
              </Text>
            </View>
            <Ionicons
              name={isLiked ? 'checkmark-circle' : 'add-circle-outline'}
              size={23}
              color={isLiked ? Palette.brandGreen : '#B3B3B3'}
            />
          </Pressable>
        }
        ListEmptyComponent={
          <Text style={[styles.emptyPlaylistsText, { color: theme.textSecondary }]}>
            Click &ldquo;+ New playlist&rdquo; to organize tracks into custom playlists.
          </Text>
        }
        renderItem={({ item }) => {
          const alreadyAdded = item.trackIds.includes(track.id);
          const firstTrack = item.trackIds[0] ? tracksById[item.trackIds[0]] : undefined;
          return (
            <Pressable
              onPress={async () => {
                if (alreadyAdded) {
                  await removeTrackFromPlaylist(item.id, track.id);
                } else {
                  await addTrackToPlaylist(item.id, track);
                }
              }}
              style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                styles.playlistRow,
                hovered && styles.playlistRowHover,
                pressed && { opacity: 0.72 },
              ]}
            >
              {firstTrack || item.artworkUrl ? (
                <TrackArtwork
                  artworkUrl={item.artworkUrl ?? firstTrack?.artworkUrl}
                  localArtworkUri={firstTrack?.localArtworkUri}
                  artworkAsset={item.artworkAsset ?? firstTrack?.artworkAsset}
                  dominantColor={firstTrack?.dominantColor}
                  size={46}
                  borderRadius={4}
                />
              ) : (
                <View style={[styles.playlistIcon, { backgroundColor: '#383838' }]}>
                  <Ionicons name="musical-notes" size={20} color="#B3B3B3" />
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[styles.plName, { color: isDesktop ? Palette.white : theme.text }]}
                  numberOfLines={1}
                >
                  {item.name}
                </Text>
                <Text style={[styles.plCount, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}>
                  {item.trackIds.length} {item.trackIds.length === 1 ? 'song' : 'songs'}
                </Text>
              </View>
              <Ionicons
                name={alreadyAdded ? 'checkmark-circle' : 'add-circle-outline'}
                size={23}
                color={alreadyAdded ? Palette.brandGreen : '#B3B3B3'}
              />
            </Pressable>
          );
        }}
      />

      <PlaylistFormModal
        visible={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={async (created) => {
          await addTrackToPlaylist(created.id, track);
        }}
      />
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 10,
    padding: 22,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
  },
  heading: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
  },
  input: {
    height: 44,
    borderRadius: 6,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamily.medium,
    fontSize: 14.5,
  },
  btnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 16,
    marginTop: Spacing.xl,
  },
  cancelBtn: {
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  cancelText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
  },
  saveBtn: {
    backgroundColor: Palette.brandGreen,
    paddingVertical: 9,
    paddingHorizontal: 22,
    borderRadius: Radii.pill,
  },
  saveText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#000000',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  sheetTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
  },
  newPlaylistText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Palette.brandGreen,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
  },
  likedIconBox: {
    width: 46,
    height: 46,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 6,
    gap: 12,
  },
  playlistRowHover: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  playlistIcon: {
    width: 46,
    height: 46,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plName: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14.5,
  },
  plCount: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    marginTop: 2,
  },
  emptyPlaylistsText: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
});
