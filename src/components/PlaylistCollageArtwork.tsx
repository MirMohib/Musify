import React, { useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { TrackArtwork } from '@/components/TrackArtwork';
import type { Track } from '@/types/music';

interface PlaylistCollageArtworkProps {
  tracks: Track[];
  fallbackArtworkUrl?: string;
  fallbackAsset?: number;
  size: number;
  borderRadius?: number;
  style?: ViewStyle;
}

/** Renders a 2x2 mosaic collage when 4+ distinct track covers exist, falling back to single cover art. */
export const PlaylistCollageArtwork = React.memo(function PlaylistCollageArtwork({
  tracks,
  fallbackArtworkUrl,
  fallbackAsset,
  size,
  borderRadius = 4,
  style,
}: PlaylistCollageArtworkProps) {
  const uniqueArtworkTracks = useMemo(() => {
    const seen = new Set<string>();
    const picked: Track[] = [];
    for (const t of tracks) {
      const key = t.localArtworkUri || t.artworkUrl;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      picked.push(t);
      if (picked.length >= 4) break;
    }
    return picked;
  }, [tracks]);

  if (uniqueArtworkTracks.length < 4) {
    const lead = uniqueArtworkTracks[0] ?? tracks[0];
    return (
      <TrackArtwork
        artworkUrl={fallbackArtworkUrl ?? lead?.artworkUrl}
        localArtworkUri={lead?.localArtworkUri}
        artworkAsset={fallbackAsset ?? lead?.artworkAsset}
        dominantColor={lead?.dominantColor}
        size={size}
        borderRadius={borderRadius}
        style={style}
      />
    );
  }

  const cellSize = size / 2;

  return (
    <View
      style={[
        styles.grid,
        {
          width: size,
          height: size,
          borderRadius,
        },
        style,
      ]}
    >
      {uniqueArtworkTracks.slice(0, 4).map((t) => (
        <TrackArtwork
          key={t.id}
          artworkUrl={t.artworkUrl}
          localArtworkUri={t.localArtworkUri}
          artworkAsset={t.artworkAsset}
          dominantColor={t.dominantColor}
          size={cellSize}
          borderRadius={0}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    overflow: 'hidden',
  },
});
