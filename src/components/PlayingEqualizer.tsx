import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { Palette } from '@/constants/theme';

interface PlayingEqualizerProps {
  active?: boolean;
  isPlaying?: boolean;
  color?: string;
  size?: 'sm' | 'md';
}

const BAR_BASES = [0.45, 0.9, 0.6];

/** Lightweight 3-bar audio equalizer that animates while playback is active. */
export const PlayingEqualizer = React.memo(function PlayingEqualizer({
  active = true,
  isPlaying = true,
  color = Palette.brandGreen,
  size = 'sm',
}: PlayingEqualizerProps) {
  const anims = useRef(BAR_BASES.map((v) => new Animated.Value(v))).current;

  useEffect(() => {
    if (!active || !isPlaying) {
      anims.forEach((val, idx) => {
        val.stopAnimation();
        val.setValue(active ? 0.35 + idx * 0.12 : 0.25);
      });
      return;
    }

    const loops = anims.map((val, idx) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(val, {
            toValue: 1,
            duration: 240 + idx * 80,
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0.28,
            duration: 260 + idx * 70,
            useNativeDriver: true,
          }),
        ])
      )
    );

    loops.forEach((loop) => loop.start());
    return () => {
      loops.forEach((loop) => loop.stop());
    };
  }, [active, isPlaying, anims]);

  if (!active) return null;

  const barHeight = size === 'md' ? 16 : 12;
  const barWidth = size === 'md' ? 3 : 2.5;

  return (
    <View
      style={[styles.container, { height: barHeight }]}
      accessibilityLabel={isPlaying ? 'Currently playing' : 'Paused track'}
    >
      {anims.map((val, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.bar,
            {
              width: barWidth,
              height: barHeight,
              backgroundColor: color,
              transform: [{ scaleY: val }],
            },
          ]}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
  },
  bar: {
    borderRadius: 1.5,
  },
});
