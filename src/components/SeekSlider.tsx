import React, { useRef, useState } from 'react';
import {
  Platform,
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
  onScrubChange?: (scrubbing: boolean) => void;
  inline?: boolean;
  showTotalDuration?: boolean;
}

interface WebPointerEventLike {
  pointerId: number;
  clientX: number;
  currentTarget: {
    getBoundingClientRect: () => { left: number; width: number };
    setPointerCapture?: (pointerId: number) => void;
    releasePointerCapture?: (pointerId: number) => void;
  };
  stopPropagation: () => void;
  preventDefault: () => void;
}

export function SeekSlider({
  positionMs,
  durationMs,
  onSeek,
  onScrubChange,
  inline = false,
  showTotalDuration = false,
}: SeekSliderProps) {
  const barRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const barLeftRef = useRef<number | null>(null);
  const barWidthRef = useRef(1);
  const dragMsRef = useRef(0);
  const activePointerIdRef = useRef<number | null>(null);

  const [barWidth, setBarWidth] = useState(1);
  const [isSeeking, setIsSeeking] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [dragMs, setDragMs] = useState(0);

  const safeDuration = Math.max(0, durationMs);
  const effectiveMs = isSeeking ? dragMs : positionMs;
  const ratio = safeDuration > 0 ? Math.max(0, Math.min(1, effectiveMs / safeDuration)) : 0;

  const refreshWindowOffset = () => {
    if (Platform.OS === 'web') return;
    barRef.current?.measureInWindow?.((x: number, _y: number, w: number) => {
      if (typeof x === 'number' && Number.isFinite(x)) {
        barLeftRef.current = x;
      }
      if (typeof w === 'number' && w > 0) {
        barWidthRef.current = w;
        setBarWidth(w);
      }
    });
  };

  const computeNativeMs = (evt: GestureResponderEvent): number => {
    const width = Math.max(1, barWidthRef.current || barWidth);
    const { pageX, locationX } = evt.nativeEvent;
    const relX =
      barLeftRef.current !== null && typeof pageX === 'number' && pageX > 0
        ? pageX - barLeftRef.current
        : locationX ?? 0;
    const clamped = Math.max(0, Math.min(1, relX / width));
    return Math.round(clamped * safeDuration);
  };

  const computeWebMs = (e: WebPointerEventLike): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    const width = Math.max(1, rect.width || barWidthRef.current || barWidth);
    const clamped = Math.max(0, Math.min(1, (e.clientX - rect.left) / width));
    return Math.round(clamped * safeDuration);
  };

  // Native (iOS / Android) touch responder handlers
  const handleNativeGrant = (evt: GestureResponderEvent) => {
    refreshWindowOffset();
    const nextMs = computeNativeMs(evt);
    dragMsRef.current = nextMs;
    setIsSeeking(true);
    setDragMs(nextMs);
    onScrubChange?.(true);
  };

  const handleNativeMove = (evt: GestureResponderEvent) => {
    const nextMs = computeNativeMs(evt);
    dragMsRef.current = nextMs;
    setDragMs(nextMs);
  };

  const handleNativeRelease = (evt: GestureResponderEvent) => {
    const target = computeNativeMs(evt);
    setIsSeeking(false);
    onScrubChange?.(false);
    if (safeDuration > 0) {
      onSeek(target);
    }
  };

  const handleNativeTerminate = () => {
    const fallbackTarget = dragMsRef.current;
    setIsSeeking(false);
    onScrubChange?.(false);
    if (safeDuration > 0) {
      onSeek(fallbackTarget);
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      barWidthRef.current = w;
      setBarWidth(w);
    }
    refreshWindowOffset();
  };

  // Web / Desktop pointer capture handlers (immune to Pressable responder conflicts)
  const webPointerProps =
    Platform.OS === 'web'
      ? ({
          onPointerEnter: () => setHovered(true),
          onPointerLeave: () => setHovered(false),
          onPointerDown: (e: WebPointerEventLike) => {
            e.stopPropagation();
            e.preventDefault();
            activePointerIdRef.current = e.pointerId;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            const nextMs = computeWebMs(e);
            dragMsRef.current = nextMs;
            setIsSeeking(true);
            setDragMs(nextMs);
            onScrubChange?.(true);
          },
          onPointerMove: (e: WebPointerEventLike) => {
            if (activePointerIdRef.current !== e.pointerId) return;
            const nextMs = computeWebMs(e);
            dragMsRef.current = nextMs;
            setDragMs(nextMs);
          },
          onPointerUp: (e: WebPointerEventLike) => {
            if (activePointerIdRef.current !== e.pointerId) return;
            activePointerIdRef.current = null;
            e.currentTarget.releasePointerCapture?.(e.pointerId);
            const target = computeWebMs(e);
            setIsSeeking(false);
            onScrubChange?.(false);
            if (safeDuration > 0) {
              onSeek(target);
            }
          },
          onPointerCancel: (e: WebPointerEventLike) => {
            if (activePointerIdRef.current !== e.pointerId) return;
            activePointerIdRef.current = null;
            setIsSeeking(false);
            onScrubChange?.(false);
          },
        } as Record<string, unknown>)
      : {};

  const nativeResponderProps =
    Platform.OS !== 'web'
      ? {
          onStartShouldSetResponder: () => true,
          onStartShouldSetResponderCapture: () => true,
          onMoveShouldSetResponder: () => true,
          onMoveShouldSetResponderCapture: () => true,
          onResponderTerminationRequest: () => false,
          onResponderGrant: handleNativeGrant,
          onResponderMove: handleNativeMove,
          onResponderRelease: handleNativeRelease,
          onResponderTerminate: handleNativeTerminate,
        }
      : {};

  const activeHighlight = (inline && hovered) || isSeeking;
  const showThumb = !inline || hovered || isSeeking;
  const thumbSize = isSeeking ? 13 : hovered ? 12 : inline ? 10 : 11;
  const touchHeight = inline ? 20 : 34;
  const thumbLeft = Math.max(0, Math.min(barWidth - thumbSize, ratio * barWidth - thumbSize / 2));

  const barElement = (
    <View
      ref={barRef}
      collapsable={false}
      style={[
        styles.touchArea,
        inline && styles.touchAreaInline,
        Platform.OS === 'web' && ({ cursor: 'pointer', touchAction: 'none', userSelect: 'none' } as never),
      ]}
      onLayout={onLayout}
      {...nativeResponderProps}
      {...webPointerProps}
    >
      <View pointerEvents="none" style={[styles.trackBg, inline && styles.trackBgInline, activeHighlight && { height: 4 }]}>
        <View
          pointerEvents="none"
          style={[
            styles.trackFill,
            {
              width: `${ratio * 100}%`,
              backgroundColor: activeHighlight ? Palette.brandGreen : Palette.white,
            },
          ]}
        />
      </View>
      {showThumb && (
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
            },
          ]}
        />
      )}
    </View>
  );

  if (inline) {
    return (
      <View style={styles.inlineRow}>
        <Text style={[styles.timeText, styles.inlineTimeLeft]}>
          {formatDuration(effectiveMs)}
        </Text>
        <View style={styles.inlineBarWrap}>{barElement}</View>
        <Text style={[styles.timeText, styles.inlineTimeRight]}>
          {showTotalDuration
            ? formatDuration(safeDuration)
            : safeDuration > 0
              ? formatRemaining(effectiveMs, safeDuration)
              : '-0:00'}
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
          {safeDuration > 0 ? formatRemaining(effectiveMs, safeDuration) : '-0:00'}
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
    minWidth: 42,
    textAlign: 'left',
    fontSize: 11,
  },
  touchArea: {
    height: 34,
    justifyContent: 'center',
  },
  touchAreaInline: {
    height: 20,
  },
  trackBg: {
    height: 4,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  trackBgInline: {
    backgroundColor: '#4D4D4D',
  },
  trackFill: {
    height: '100%',
    backgroundColor: Palette.white,
    borderRadius: 4,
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
