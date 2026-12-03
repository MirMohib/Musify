import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { FontFamily, Palette } from '@/constants/theme';
import { persistPickedAvatarFile } from '@/services/storage/localFileUtils';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';

function getInitials(name?: string): string {
  const clean = (name ?? '').trim();
  if (!clean) return 'M';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 1).toUpperCase();
}

/**
 * Lets the user pick a custom profile image from Files/Photos or Electron dialog
 * and copies it into persistent app documents storage.
 */
export async function pickProfileAvatarUri(): Promise<string | null> {
  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.electronAPI?.files?.pickAvatarImage
  ) {
    const picked = await window.electronAPI.files.pickAvatarImage();
    return picked.canceled ? null : picked.dataUrl ?? null;
  }

  const res = await DocumentPicker.getDocumentAsync({
    type: ['image/*'],
    multiple: false,
    copyToCacheDirectory: true,
  });

  if (res.canceled || !res.assets?.[0]) {
    return null;
  }

  const asset = res.assets[0];
  const extMatch = (asset.name || '').match(/\.(png|jpg|jpeg|webp|heic)$/i);
  const ext = extMatch ? extMatch[0].toLowerCase() : '.jpg';
  return persistPickedAvatarFile(asset.uri, ext);
}

interface ProfileAvatarProps {
  size?: number;
  onPress?: () => void;
  showEditOverlayOnHover?: boolean;
  accessibilityLabel?: string;
}

export const ProfileAvatar = React.memo(function ProfileAvatar({
  size = 34,
  onPress,
  showEditOverlayOnHover = false,
  accessibilityLabel = 'Open profile menu',
}: ProfileAvatarProps) {
  const theme = useAppTheme();
  const profile = useSettingsStore((s) => s.profile);
  const initials = getInitials(profile.name);
  const fontSize = Math.max(12, Math.round(size * 0.42));
  const crop = profile.avatarCrop;

  const circleGeometry = {
    width: size,
    height: size,
    borderRadius: size / 2,
  };

  const renderInner = () => {
    if (!profile.avatarUri) {
      return (
        <View
          style={[
            styles.fallback,
            circleGeometry,
            { backgroundColor: Palette.brandGreen },
          ]}
        >
          <Text style={[styles.initials, { fontSize }]}>{initials}</Text>
        </View>
      );
    }

    if (crop && (crop.zoom !== 1 || crop.offsetXRatio !== 0 || crop.offsetYRatio !== 0)) {
      const aspect = crop.aspect && crop.aspect > 0 ? crop.aspect : 1;
      const baseW = aspect >= 1 ? size * aspect : size;
      const baseH = aspect >= 1 ? size : size / aspect;
      return (
        <View
          style={[
            styles.circleClip,
            circleGeometry,
            { backgroundColor: theme.surfaceElevated },
          ]}
        >
          <Image
            source={{ uri: profile.avatarUri }}
            cachePolicy="memory-disk"
            contentFit="cover"
            style={{
              position: 'absolute',
              width: baseW,
              height: baseH,
              left: (size - baseW) / 2,
              top: (size - baseH) / 2,
              transform: [
                { translateX: crop.offsetXRatio * size },
                { translateY: crop.offsetYRatio * size },
                { scale: crop.zoom },
              ],
            }}
          />
        </View>
      );
    }

    return (
      <View
        style={[
          styles.circleClip,
          circleGeometry,
          { backgroundColor: theme.surfaceElevated },
        ]}
      >
        <Image
          source={{ uri: profile.avatarUri }}
          cachePolicy="memory-disk"
          style={{ width: size, height: size }}
          contentFit="cover"
        />
      </View>
    );
  };

  if (!onPress) return renderInner();

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.pressableCircle,
        circleGeometry,
        pressed && { opacity: 0.82 },
      ]}
    >
      {({ hovered }: { hovered?: boolean }) => (
        <>
          {renderInner()}
          {showEditOverlayOnHover && hovered && (
            <View style={[styles.hoverOverlay, circleGeometry]}>
              <Ionicons name="pencil-outline" size={Math.max(20, Math.round(size * 0.22))} color={Palette.white} />
              {size >= 120 && <Text style={styles.hoverOverlayText}>Choose photo</Text>}
            </View>
          )}
        </>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  circleClip: {
    overflow: 'hidden',
  },
  pressableCircle: {
    overflow: 'hidden',
    position: 'relative',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: {
    fontFamily: FontFamily.bold,
    color: '#121212',
  },
  hoverOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  hoverOverlayText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: Palette.white,
  },
});
