import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Spacing } from '@/constants/theme';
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

  const cardWidth = isDesktop ? size + 24 : size;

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
        pressed && { opacity: 0.82 },
      ]}
    >
      <View style={styles.artworkBox}>
        <TrackArtwork
          artworkUrl={artworkUrl}
          localArtworkUri={localArtworkUri}
          artworkAsset={artworkAsset}
          dominantColor={dominantColor}
          size={size}
          borderRadius={circular ? size / 2 : 6}
          circular={circular}
        />

        {isDesktop && hovered && (
          <View style={[styles.hoverPlayBadge, circular && { bottom: 6, right: 6 }]}>
            <Ionicons name="play" size={20} color="#000000" style={{ marginLeft: 2 }} />
          </View>
        )}
      </View>

      <View style={[styles.textWrap, circular && styles.centerText]}>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[
            styles.title,
            { color: isDesktop ? Palette.white : theme.text },
            isDesktop && { fontSize: 14.5, lineHeight: 19 },
            circular && { textAlign: 'center' },
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[
              styles.subtitle,
              { color: isDesktop ? '#B3B3B3' : theme.textSecondary },
              isDesktop && { fontSize: 13, lineHeight: 18 },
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
    padding: 12,
    borderRadius: 6,
    backgroundColor: 'transparent',
    marginRight: 2,
  },
  desktopCardHover: {
    backgroundColor: '#1F1F1F',
  },
  artworkBox: {
    position: 'relative',
  },
  hoverPlayBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.42,
    shadowRadius: 10,
    elevation: 8,
  },
  textWrap: {
    marginTop: Spacing.sm,
    gap: 3,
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
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    lineHeight: 16,
  },
});
