import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MusifyLogo } from '@/components/MusifyLogo';
import { FigmaAssets } from '@/constants/figmaAssets';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { importLibraryBackupFromFile } from '@/services/storage/backup';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useSettingsStore } from '@/store/useSettingsStore';

const HERO_TILES = [
  { key: 't1', source: FigmaAssets.popDisc, rotate: '-10deg' },
  { key: 't2', source: FigmaAssets.artistLana, rotate: '6deg' },
  { key: 't3', source: FigmaAssets.album1, rotate: '-6deg' },
  { key: 't4', source: FigmaAssets.artistMarvin, rotate: '9deg' },
];

export default function StartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useIsDesktop();
  const completeOnboarding = useSettingsStore((s) => s.completeOnboarding);
  const refreshDiscovery = useLibraryStore((s) => s.refreshDiscovery);
  const [restoring, setRestoring] = useState(false);

  const handleGuest = async () => {
    await completeOnboarding({
      name: 'Guest',
      email: '',
      isGuest: true,
    });
    router.replace('/(tabs)');
  };

  const handleRestoreBackup = async () => {
    setRestoring(true);
    try {
      const res = await importLibraryBackupFromFile();
      if (res.canceled) return;
      if (!useSettingsStore.getState().settings.offlineOnly) {
        refreshDiscovery().catch(() => {});
      }
      Alert.alert(
        'Backup Restored',
        `Imported ${res.playlistsImported} playlist(s) and ${res.likedImported} liked song(s).`
      );
      router.replace('/(tabs)');
    } catch (err) {
      Alert.alert(
        'Restore Failed',
        err instanceof Error ? err.message : 'Unable to read backup file.'
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={['rgba(29, 185, 84, 0.22)', 'rgba(16, 24, 20, 0.85)', Palette.bgDarkest]}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top, 28),
            paddingBottom: Math.max(insets.bottom, 28),
          },
          isDesktop && styles.scrollContentDesktop,
        ]}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.cardShell, isDesktop && styles.cardShellDesktop]}>
          <View style={[styles.heroWrap, isDesktop && { height: 270 }]}>
            <View style={styles.mosaicRow}>
              {HERO_TILES.map((tile) => (
                <View
                  key={tile.key}
                  style={[
                    styles.mosaicTile,
                    { transform: [{ rotate: tile.rotate }] },
                  ]}
                >
                  <Image source={tile.source} style={styles.mosaicImg} contentFit="cover" />
                </View>
              ))}
            </View>

            <LinearGradient
              colors={['rgba(18,18,18,0.1)', 'rgba(18,18,18,0.78)', Palette.bgDarkest]}
              locations={[0.1, 0.68, 1]}
              style={StyleSheet.absoluteFill}
            />

            <View style={styles.logoCenter}>
              <View style={styles.logoGlowRing}>
                <MusifyLogo size={72} />
              </View>
              <Text style={styles.brandTitle}>Musify</Text>
            </View>
          </View>

          <View style={styles.body}>
            <Text style={styles.headline}>
              Your Music.{'\n'}Synced Everywhere.
            </Text>
            <Text style={styles.subtitle}>
              Sign in to sync your playlists, liked songs, and followed artists across Mobile &amp; Desktop—or use Musify 100% offline on this device.
            </Text>

            <Pressable
              onPress={() =>
                router.push({ pathname: '/auth' as never, params: { from: 'onboarding' } })
              }
              style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.86 }]}
            >
              <Text style={styles.primaryBtnText}>Sign in or Create Account</Text>
            </Pressable>

            <Pressable
              onPress={() => router.push('/onboarding/signup')}
              style={({ pressed }) => [styles.outlineBtn, pressed && { opacity: 0.78 }]}
            >
              <Ionicons
                name="person-outline"
                size={19}
                color={Palette.offWhite}
                style={styles.btnIcon}
              />
              <Text style={styles.outlineBtnText}>Set up local offline profile</Text>
            </Pressable>

            <Pressable
              onPress={handleRestoreBackup}
              disabled={restoring}
              style={({ pressed }) => [styles.outlineBtn, pressed && { opacity: 0.75 }]}
            >
              {restoring ? (
                <ActivityIndicator size="small" color={Palette.offWhite} style={styles.btnIcon} />
              ) : (
                <Ionicons
                  name="cloud-upload-outline"
                  size={19}
                  color={Palette.offWhite}
                  style={styles.btnIcon}
                />
              )}
              <Text style={styles.outlineBtnText}>
                {restoring ? 'Restoring backup...' : 'Restore from backup'}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleGuest}
              style={({ pressed }) => [styles.guestBtn, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.guestText}>Skip &amp; continue as Guest</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Palette.bgDarkest,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  scrollContentDesktop: {
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  cardShell: {
    width: '100%',
  },
  cardShellDesktop: {
    maxWidth: 460,
    backgroundColor: '#14141A',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    overflow: 'hidden',
    paddingBottom: Spacing.lg,
  },
  heroWrap: {
    height: 320,
    width: '100%',
    position: 'relative',
    justifyContent: 'flex-end',
    alignItems: 'center',
    overflow: 'hidden',
  },
  mosaicRow: {
    position: 'absolute',
    top: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    opacity: 0.62,
  },
  mosaicTile: {
    width: 92,
    height: 92,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#1E1E26',
  },
  mosaicImg: {
    width: '100%',
    height: '100%',
  },
  logoCenter: {
    alignItems: 'center',
    marginBottom: 14,
    gap: 10,
  },
  logoGlowRing: {
    padding: 8,
    borderRadius: 50,
    backgroundColor: 'rgba(176, 249, 21, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(176, 249, 21, 0.25)',
  },
  brandTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: Palette.white,
    letterSpacing: -0.5,
  },
  body: {
    paddingHorizontal: 32,
    alignItems: 'center',
  },
  headline: {
    fontFamily: FontFamily.bold,
    fontSize: 28,
    lineHeight: 36,
    color: Palette.white,
    textAlign: 'center',
    letterSpacing: -0.6,
    marginBottom: 12,
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: Palette.mutedText,
    textAlign: 'center',
    marginBottom: 26,
  },
  primaryBtn: {
    width: '100%',
    height: 49,
    borderRadius: Radii.pill,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  primaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: '#0A0A0E',
  },
  outlineBtn: {
    width: '100%',
    height: 49,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  btnIcon: {
    position: 'absolute',
    left: 20,
  },
  outlineBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: Palette.offWhite,
  },
  guestBtn: {
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  guestText: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: Palette.mutedText,
  },
});
