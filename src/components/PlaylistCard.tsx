import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useAppTheme } from '@/store/useSettingsStore';

interface PlaylistCardProps {
  title: string;
  subtitle?: string;
  artworkUrl?: string;
  localArtworkUri?: string;
  artworkAsset?: number;
  dominantColor?: string;
  size?: number;
  circular?: boolean;
  onPress: () => void;
}

export const PlaylistCard = React.memo(function PlaylistCard({
  title,
  subtitle,
  artworkUrl,
  localArtworkUri,
  artworkAsset,
  dominantColor,
  size = 148,
  circular = false,
  onPress,
}: PlaylistCardProps) {
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();
  const [hovered, setHovered] = useState(false);

  const cardWidth = isDesktop ? size + 20 : size;

  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        styles.container,
        { width: cardWidth },
        isDesktop && styles.desktopCard,
        isDesktop && hovered && styles.desktopCardHover,
        pressed && { opacity: 0.8 },
      ]}
    >
      <View style={styles.artworkBox}>
        <TrackArtwork
          artworkUrl={artworkUrl}
          localArtworkUri={localArtworkUri}
          artworkAsset={artworkAsset}
          dominantColor={dominantColor}
          size={size}
          borderRadius={circular ? size / 2 : isDesktop ? 8 : 6}
          circular={circular}
        />

        {isDesktop && hovered && (
          <View style={[styles.hoverPlayBadge, circular && { bottom: 6, right: 6 }]}>
            <Ionicons name="play" size={19} color="#08080C" style={{ marginLeft: 2 }} />
          </View>
        )}
      </View>

      <View style={[styles.textWrap, circular && styles.centerText]}>
        <Text
          numberOfLines={subtitle ? 1 : 2}
          style={[
            styles.title,
            { color: theme.text },
            isDesktop && { fontSize: 13.5 },
            circular && { textAlign: 'center' },
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={2}
            style={[
              styles.subtitle,
              { color: theme.textSecondary },
              circular && { textAlign: 'center' },
            ]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  container: {
    marginRight: Spacing.md,
  },
  desktopCard: {
    padding: 10,
    borderRadius: Radii.lg,
    backgroundColor: 'rgba(255,255,255,0.025)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.04)',
    marginRight: 12,
  },
  desktopCardHover: {
    backgroundColor: 'rgba(255,255,255,0.085)',
    borderColor: 'rgba(255,255,255,0.12)',
  },
  artworkBox: {
    position: 'relative',
  },
  hoverPlayBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    marginTop: Spacing.sm,
    gap: 2,
  },
  centerText: {
    alignItems: 'center',
  },
  title: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    lineHeight: 17,
  },
  subtitle: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    lineHeight: 16,
  },
});
