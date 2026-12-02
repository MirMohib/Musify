import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pickProfileAvatarUri } from '@/components/ProfileAvatar';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useSettingsStore } from '@/store/useSettingsStore';

export default function LocalProfileSetupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useSettingsStore((s) => s.profile);
  const updateProfile = useSettingsStore((s) => s.updateProfile);

  const [name, setName] = useState(
    profile.name && profile.name !== 'Listener' && profile.name !== 'Guest' ? profile.name : ''
  );
  const [avatarUri, setAvatarUri] = useState<string | undefined>(profile.avatarUri);

  const isValid = name.trim().length > 0;

  const handlePickAvatar = async () => {
    const uri = await pickProfileAvatarUri();
    if (uri) {
      setAvatarUri(uri);
    }
  };

  const handleNext = async () => {
    if (!isValid) return;
    await updateProfile({
      name: name.trim(),
      email: '',
      avatarUri,
      isGuest: false,
    });
    router.push('/onboarding/choose-artists');
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backCircle} hitSlop={10}>
          <Ionicons name="chevron-back" size={18} color={Palette.white} />
        </Pressable>
        <Text style={styles.headerTitle}>Your Profile</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.avatarBlock}>
          <Pressable
            onPress={handlePickAvatar}
            style={({ pressed }) => [styles.avatarCircle, pressed && { opacity: 0.8 }]}
            accessibilityLabel="Choose profile photo"
          >
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImg} contentFit="cover" />
            ) : (
              <Ionicons name="camera-outline" size={32} color={Palette.white} />
            )}
            <View style={styles.editBadge}>
              <Ionicons name="pencil" size={12} color="#121212" />
            </View>
          </Pressable>
          <Text style={styles.avatarHint}>Tap to add an optional photo</Text>
        </View>

        <Text style={styles.prompt}>What should we call you?</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Your display name"
          placeholderTextColor="rgba(255,255,255,0.45)"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={handleNext}
          style={styles.input}
        />
        <Text style={styles.helper}>
          Saved locally on this device only. No account, password, or tracking required.
        </Text>

        <View style={styles.nextWrap}>
          <Pressable
            onPress={handleNext}
            disabled={!isValid}
            style={[
              styles.nextBtn,
              {
                backgroundColor: isValid ? Palette.brandGreen : '#535353',
              },
            ]}
          >
            <Text
              style={[
                styles.nextBtnText,
                { color: isValid ? '#121212' : '#B3B3B3' },
              ]}
            >
              Next
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Palette.bgDarkest,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  backCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#0A0A0A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Palette.white,
  },
  content: {
    flexGrow: 1,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: Spacing.xxl,
    paddingTop: Spacing.lg,
  },
  avatarBlock: {
    alignItems: 'center',
    marginBottom: Spacing.xxl,
  },
  avatarCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#282828',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarImg: {
    width: 96,
    height: 96,
    borderRadius: 48,
  },
  editBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Palette.bgDarkest,
  },
  avatarHint: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Palette.mutedText,
    marginTop: 10,
  },
  prompt: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: Palette.white,
    marginBottom: Spacing.sm,
  },
  input: {
    height: 51,
    borderRadius: 8,
    backgroundColor: '#24242C',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamily.medium,
    fontSize: 16,
    color: Palette.white,
    outlineStyle: 'none',
  } as never,
  helper: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 18,
    color: Palette.mutedText,
    marginTop: 10,
  },
  nextWrap: {
    alignItems: 'center',
    marginTop: 42,
  },
  nextBtn: {
    width: 120,
    height: 44,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
  },
});
