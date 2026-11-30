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
import { FontFamily, Palette, Radii } from '@/constants/theme';
import { importLibraryBackupFromFile } from '@/services/storage/backup';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useSettingsStore } from '@/store/useSettingsStore';

export default function StartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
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
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 28) },
        ]}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroWrap}>
          <Image
            source={FigmaAssets.startHero}
            style={styles.heroImage}
            contentFit="cover"
          />
          <LinearGradient
            colors={['rgba(18,18,18,0.05)', 'rgba(18,18,18,0.65)', Palette.bgDarkest]}
            locations={[0.15, 0.7, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.logoWrap}>
            <MusifyLogo size={54} circleColor={Palette.white} waveColor={Palette.bgDarkest} />
          </View>
        </View>

        <View style={styles.body}>
          <Text style={styles.headline}>
            Your Music.{'\n'}Free &amp; Offline-First.
          </Text>
          <Text style={styles.subtitle}>
            Stream Creative Commons &amp; open music, play local device audio, and keep your library on your device—no account required.
          </Text>

          <Pressable
            onPress={() => router.push('/onboarding/signup')}
            style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.primaryBtnText}>Set up profile</Text>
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
  },
  heroWrap: {
    height: 410,
    width: '100%',
    position: 'relative',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  heroImage: {
    ...StyleSheet.absoluteFill,
  },
  logoWrap: {
    marginBottom: 8,
    zIndex: 2,
  },
  body: {
    paddingHorizontal: 32,
    alignItems: 'center',
    paddingTop: 6,
  },
  headline: {
    fontFamily: FontFamily.bold,
    fontSize: 28,
    lineHeight: 35,
    color: Palette.white,
    textAlign: 'center',
    marginBottom: 12,
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: Palette.mutedText,
    textAlign: 'center',
    marginBottom: 28,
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
    color: '#000000',
  },
  outlineBtn: {
    width: '100%',
    height: 49,
    borderRadius: Radii.pill,
    backgroundColor: Palette.bgDarkest,
    borderWidth: 0.8,
    borderColor: 'rgba(255,255,255,0.65)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    position: 'relative',
  },
  btnIcon: {
    position: 'absolute',
    left: 20,
  },
  outlineBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: Palette.offWhite,
  },
  guestBtn: {
    marginTop: 10,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  guestText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: Palette.mutedText,
  },
});
