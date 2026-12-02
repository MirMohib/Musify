import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';

import { FontFamily, Palette } from '@/constants/theme';
import { formatDuration, formatRemaining } from '@/utils/format';

interface SeekSliderProps {
  positionMs: number;
  durationMs: number;
  onSeek: (positionMs: number) => void;
  inline?: boolean;
}

export function SeekSlider({
  positionMs,
  durationMs,
  onSeek,
  inline = false,
}: SeekSliderProps) {
  const [barWidth, setBarWidth] = useState(1);
  const [isSeeking, setIsSeeking] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [dragMs, setDragMs] = useState(0);

  const effectiveMs = isSeeking ? dragMs : positionMs;
  const ratio = durationMs > 0 ? Math.max(0, Math.min(1, effectiveMs / durationMs)) : 0;

  const extractRelativeX = (evt: GestureResponderEvent): number => {
    if (Platform.OS === 'web') {
      const target = evt.currentTarget as unknown as {
        getBoundingClientRect?: () => { left: number; width: number };
      } | null;
      const pageX = (evt.nativeEvent as unknown as { clientX?: number; pageX?: number })?.clientX
        ?? evt.nativeEvent.pageX;
      if (target?.getBoundingClientRect && typeof pageX === 'number') {
        const rect = target.getBoundingClientRect();
        if (rect.width > 0) {
          return pageX - rect.left;
        }
      }
    }
    return evt.nativeEvent.locationX ?? 0;
  };

  const computeMs = (locationX: number) => {
    const clamped = Math.max(0, Math.min(1, locationX / Math.max(1, barWidth)));
    return Math.round(clamped * Math.max(0, durationMs));
  };

  const handleGrant = (evt: GestureResponderEvent) => {
    setIsSeeking(true);
    setDragMs(computeMs(extractRelativeX(evt)));
  };

  const handleMove = (evt: GestureResponderEvent) => {
    setDragMs(computeMs(extractRelativeX(evt)));
  };

  const handleRelease = (evt: GestureResponderEvent) => {
    const target = computeMs(extractRelativeX(evt));
    setIsSeeking(false);
    onSeek(target);
  };

  const onLayout = (e: LayoutChangeEvent) => {
    setBarWidth(e.nativeEvent.layout.width);
  };

  const activeHighlight = inline && (hovered || isSeeking);
  const thumbSize = isSeeking ? 13 : hovered ? 11 : inline ? 9 : 10;
  const touchHeight = inline ? 20 : 26;
  const thumbLeft = Math.max(0, Math.min(barWidth - thumbSize, ratio * barWidth - thumbSize / 2));

  const barElement = (
    <Pressable
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={[styles.touchArea, inline && styles.touchAreaInline]}
      onLayout={onLayout}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderRelease={handleRelease}
      onResponderTerminate={() => setIsSeeking(false)}
    >
      <View style={[styles.trackBg, activeHighlight && { height: 4.5 }]}>
        <View
          style={[
            styles.trackFill,
            {
              width: `${ratio * 100}%`,
              backgroundColor: activeHighlight ? Palette.brandGreen : Palette.white,
            },
          ]}
        />
      </View>
      {(!inline || hovered || isSeeking || durationMs > 0) && (
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              width: thumbSize,
              height: thumbSize,
              borderRadius: thumbSize / 2,
              left: thumbLeft,
              top: (touchHeight - thumbSize) / 2,
              opacity: inline && !hovered && !isSeeking ? 0.9 : 1,
            },
          ]}
        />
      )}
    </Pressable>
  );

  if (inline) {
    return (
      <View style={styles.inlineRow}>
        <Text style={[styles.timeText, styles.inlineTimeLeft]}>
          {formatDuration(effectiveMs)}
        </Text>
        <View style={styles.inlineBarWrap}>{barElement}</View>
        <Text style={[styles.timeText, styles.inlineTimeRight]}>
          {durationMs > 0 ? formatRemaining(effectiveMs, durationMs) : '-0:00'}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {barElement}

      <View style={styles.timeRow}>
        <Text style={styles.timeText}>{formatDuration(effectiveMs)}</Text>
        <Text style={styles.timeText}>
          {durationMs > 0 ? formatRemaining(effectiveMs, durationMs) : '-0:00'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  inlineRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inlineBarWrap: {
    flex: 1,
    minWidth: 0,
  },
  inlineTimeLeft: {
    minWidth: 34,
    textAlign: 'right',
    fontSize: 11,
  },
  inlineTimeRight: {
    minWidth: 40,
    textAlign: 'left',
    fontSize: 11,
  },
  touchArea: {
    height: 26,
    justifyContent: 'center',
  },
  touchAreaInline: {
    height: 20,
  },
  trackBg: {
    height: 3.5,
    borderRadius: 3.5,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    backgroundColor: Palette.white,
    borderRadius: 3.5,
  },
  thumb: {
    position: 'absolute',
    backgroundColor: Palette.white,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 1,
  },
  timeText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: 'rgba(255,255,255,0.72)',
    fontVariant: ['tabular-nums'],
  },
});
