import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { Palette } from '@/constants/theme';
import { useAppTheme } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';
import { normalizeHex } from '@/utils/colorUtils';
import { sanitizeMediaUri } from '@/utils/security';

interface TrackArtworkProps {
  artworkUrl?: string;
  localArtworkUri?: string;
  artworkAsset?: number;
  dominantColor?: string;
  size: number;
  borderRadius?: number;
  circular?: boolean;
  iconName?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
}

export const TrackArtwork = React.memo(function TrackArtwork({
  artworkUrl,
  localArtworkUri,
  artworkAsset,
  dominantColor,
  size,
  borderRadius = 4,
  circular = false,
  iconName = 'musical-notes',
  style,
}: TrackArtworkProps) {
  const theme = useAppTheme();
  const radius = circular ? size / 2 : borderRadius;
  const resolvedUri = sanitizeMediaUri(localArtworkUri || artworkUrl, { allowLocal: true });
  const safeDominantColor = normalizeHex(dominantColor);
  const source = resolvedUri ? { uri: resolvedUri } : artworkAsset;

  if (source) {
    return (
      <Image
        source={source}
        cachePolicy="memory-disk"
        recyclingKey={resolvedUri ?? String(artworkAsset)}
        style={[
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: Palette.surfaceCard,
          },
          style as never,
        ]}
        contentFit="cover"
        transition={150}
      />
    );
  }

  return (
    <LinearGradient
      colors={[safeDominantColor || theme.surfaceElevated, theme.background]}
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: radius,
        },
        style,
      ]}
    >
      <Ionicons name={iconName} size={Math.max(16, Math.round(size * 0.42))} color="#FFFFFF" />
    </LinearGradient>
  );
});

export function getTrackArtworkProps(track?: Partial<Track> | null) {
  return {
    artworkUrl: track?.artworkUrl,
    artworkAsset: track?.artworkAsset,
    dominantColor: track?.dominantColor,
  };
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
