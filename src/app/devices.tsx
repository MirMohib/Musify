import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FontFamily, Palette, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';

function formatQualityLabel(quality: string): string {
  if (!quality) return 'High';
  return quality.charAt(0).toUpperCase() + quality.slice(1);
}

export default function DevicesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();

  const activeDeviceName = usePlayerStore((s) => s.activeDeviceName);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const audioQuality = useSettingsStore((s) => s.settings.audioQuality);

  const sheetBg = isDesktop ? '#282828' : theme.isDark ? '#1B1B1B' : theme.surface;
  const cardBg = isDesktop ? '#333333' : theme.isDark ? '#282828' : theme.surfaceElevated;

  const handleBluetoothAirplay = async () => {
    if (Platform.OS === 'web') {
      Alert.alert(
        'Audio Output',
        'Audio output follows your system sound output device on Desktop.'
      );
      return;
    }
    try {
      await Linking.openSettings();
    } catch {
      Alert.alert(
        'Audio Output',
        'Use Control Center (iOS) or Bluetooth settings to route audio to AirPlay or Bluetooth devices.'
      );
    }
  };

  return (
    <View style={[styles.backdrop, isDesktop && styles.backdropDesktop]}>
      <Pressable
        style={isDesktop ? StyleSheet.absoluteFill : styles.dismissArea}
        onPress={() => router.back()}
        accessibilityLabel="Close Connect"
      />

      <View
        style={[
          isDesktop ? styles.dialogDesktop : styles.sheet,
          {
            backgroundColor: sheetBg,
            paddingBottom: isDesktop ? 22 : Math.max(insets.bottom, 18),
          },
        ]}
      >
        {!isDesktop && (
          <View
            style={[
              styles.handle,
              {
                backgroundColor: theme.isDark
                  ? 'rgba(255,255,255,0.32)'
                  : 'rgba(0,0,0,0.22)',
              },
            ]}
          />
        )}

        <View style={styles.headerRow}>
          <Text style={[styles.title, { color: isDesktop ? Palette.white : theme.text }]}>
            Connect to a device
          </Text>
          {isDesktop && (
            <Pressable
              onPress={() => router.back()}
              hitSlop={8}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.closeIconBtn,
                hovered && { backgroundColor: 'rgba(255,255,255,0.1)' },
              ]}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={19} color="#B3B3B3" />
            </Pressable>
          )}
        </View>

        <View style={isDesktop ? styles.bodyDesktop : styles.body}>
          {/* Active device card matching Spotify Connect */}
          <View style={[styles.deviceCard, { backgroundColor: cardBg }]}>
            <View style={{ flex: 1, minWidth: 0, paddingRight: 12 }}>
              <View style={styles.deviceNameRow}>
                <Text
                  style={[
                    styles.deviceName,
                    { color: isDesktop ? Palette.white : theme.text },
                  ]}
                  numberOfLines={1}
                >
                  {isDesktop && activeDeviceName === 'This Phone'
                    ? 'This Computer'
                    : activeDeviceName}
                </Text>
                <View
                  style={[
                    styles.qualityPill,
                    { backgroundColor: isDesktop ? '#484848' : theme.isDark ? '#3E3E3E' : 'rgba(0,0,0,0.1)' },
                  ]}
                >
                  <Text style={[styles.qualityText, { color: '#D4D4D4' }]}>
                    {formatQualityLabel(audioQuality)}
                  </Text>
                </View>
              </View>

              <Text style={styles.nowPlayingMeta} numberOfLines={1}>
                {currentTrack
                  ? `${currentTrack.title} — ${currentTrack.artist}`
                  : 'Current playback device'}
              </Text>
            </View>

            <Ionicons
              name={isDesktop ? 'desktop-outline' : 'phone-portrait-outline'}
              size={24}
              color={Palette.brandGreen}
            />
          </View>

          <Text style={[styles.emptyNetworkText, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}>
            No other devices found on this network.
          </Text>
        </View>

        <View style={styles.footer}>
          <Pressable
            onPress={handleBluetoothAirplay}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.bluetoothBtn,
              { backgroundColor: cardBg },
              hovered && { backgroundColor: '#3E3E3E' },
              pressed && { opacity: 0.78 },
            ]}
          >
            <Ionicons
              name={isDesktop ? 'volume-high-outline' : 'bluetooth'}
              size={18}
              color={isDesktop ? Palette.white : theme.text}
            />
            <Text style={[styles.bluetoothText, { color: isDesktop ? Palette.white : theme.text }]}>
              {isDesktop ? 'System Audio Output Info' : 'Bluetooth & Airplay'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'flex-end',
  },
  backdropDesktop: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    height: '70%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
    paddingHorizontal: Spacing.lg,
  },
  dialogDesktop: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 12,
    paddingTop: 20,
    paddingHorizontal: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.58,
    shadowRadius: 28,
    elevation: 18,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
  },
  closeIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
  },
  body: {
    flex: 1,
  },
  bodyDesktop: {
    paddingBottom: 6,
  },
  deviceCard: {
    borderRadius: 10,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  deviceNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  deviceName: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    flexShrink: 1,
  },
  qualityPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  qualityText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
  },
  nowPlayingMeta: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: Palette.brandGreen,
    marginTop: 5,
  },
  emptyNetworkText: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    textAlign: 'center',
    marginVertical: 18,
  },
  footer: {
    paddingTop: 4,
  },
  bluetoothBtn: {
    borderRadius: 8,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  bluetoothText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
  },
});
