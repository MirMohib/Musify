import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BottomSheetModal } from '@/components/BottomSheetModal';
import { FontFamily, Palette, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme } from '@/store/useSettingsStore';

const SLEEP_OPTIONS: { label: string; minutes?: number; endOfTrack?: boolean }[] = [
  { label: '5 minutes', minutes: 5 },
  { label: '10 minutes', minutes: 10 },
  { label: '15 minutes', minutes: 15 },
  { label: '30 minutes', minutes: 30 },
  { label: '45 minutes', minutes: 45 },
  { label: '1 hour', minutes: 60 },
  { label: 'End of track', endOfTrack: true },
];

interface SleepTimerSheetProps {
  visible: boolean;
  onClose: () => void;
}

function DurationCountdown({ endsAt }: { endsAt: number }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const remSec = Math.max(0, Math.ceil((endsAt - nowMs) / 1000));
  const mins = Math.floor(remSec / 60);
  const secs = remSec % 60;
  return (
    <Text style={styles.activeSubtitle}>
      {`${mins}:${secs.toString().padStart(2, '0')} remaining`}
    </Text>
  );
}

export function SleepTimerSheet({ visible, onClose }: SleepTimerSheetProps) {
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();
  const sleepTimerMode = usePlayerStore((s) => s.sleepTimerMode);
  const sleepTimerEndsAt = usePlayerStore((s) => s.sleepTimerEndsAt);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);
  const setSleepTimerEndOfTrack = usePlayerStore((s) => s.setSleepTimerEndOfTrack);

  return (
    <BottomSheetModal visible={visible} onClose={onClose} maxHeight="72%">
      <View
        style={[
          styles.header,
          isDesktop && styles.headerDesktop,
          { borderBottomColor: isDesktop ? 'rgba(255,255,255,0.1)' : theme.border },
        ]}
      >
        <View style={isDesktop ? { flex: 1 } : { alignItems: 'center' }}>
          <Text style={[styles.title, { color: isDesktop ? Palette.white : theme.text }]}>
            Sleep timer
          </Text>
          {sleepTimerMode === 'end_of_track' && (
            <Text style={styles.activeSubtitle}>Stops at end of track</Text>
          )}
          {visible && sleepTimerMode === 'duration' && sleepTimerEndsAt !== null && (
            <DurationCountdown key={sleepTimerEndsAt} endsAt={sleepTimerEndsAt} />
          )}
        </View>
        {isDesktop && (
          <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close sleep timer">
            <Ionicons name="close" size={19} color="#B3B3B3" />
          </Pressable>
        )}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        {SLEEP_OPTIONS.map((opt) => {
          const isActive = opt.endOfTrack && sleepTimerMode === 'end_of_track';

          return (
            <Pressable
              key={opt.label}
              onPress={() => {
                if (opt.endOfTrack) {
                  setSleepTimerEndOfTrack();
                } else if (opt.minutes) {
                  setSleepTimer(opt.minutes);
                }
                onClose();
              }}
              style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                styles.optionRow,
                isDesktop && styles.optionRowDesktop,
                hovered && styles.optionRowHover,
                pressed && { opacity: 0.65 },
              ]}
            >
              <Text
                style={[
                  styles.optionText,
                  {
                    color: isActive
                      ? Palette.brandGreen
                      : isDesktop
                        ? Palette.white
                        : theme.text,
                  },
                ]}
              >
                {opt.label}
              </Text>
              {isActive && (
                <Ionicons name="checkmark" size={19} color={Palette.brandGreen} />
              )}
            </Pressable>
          );
        })}

        {sleepTimerMode !== 'off' && (
          <Pressable
            onPress={() => {
              setSleepTimer(null);
              onClose();
            }}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.optionRow,
              isDesktop && styles.optionRowDesktop,
              styles.turnOffRow,
              { borderTopColor: isDesktop ? 'rgba(255,255,255,0.1)' : theme.border },
              hovered && styles.optionRowHover,
              pressed && { opacity: 0.65 },
            ]}
          >
            <Text style={[styles.optionText, { color: theme.danger }]}>Turn off timer</Text>
          </Pressable>
        )}
      </ScrollView>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    paddingBottom: 14,
    paddingHorizontal: Spacing.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerDesktop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 16.5,
  },
  activeSubtitle: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Palette.brandGreen,
    marginTop: 4,
  },
  list: {
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
  optionRowDesktop: {
    paddingVertical: 10,
  },
  optionRowHover: {
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  optionText: {
    fontFamily: FontFamily.medium,
    fontSize: 14.5,
  },
  turnOffRow: {
    marginTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
