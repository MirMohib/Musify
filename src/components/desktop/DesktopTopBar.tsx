import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProfileAvatar } from '@/components/ProfileAvatar';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useSettingsStore } from '@/store/useSettingsStore';

export function DesktopTopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const profile = useSettingsStore((s) => s.profile);
  const rightPanelOpen = useDesktopUiStore((s) => s.rightPanelOpen);
  const rightPanelTab = useDesktopUiStore((s) => s.rightPanelTab);
  const toggleRightPanel = useDesktopUiStore((s) => s.toggleRightPanel);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleForward = () => {
    if (typeof window !== 'undefined' && window.history?.forward) {
      window.history.forward();
    }
  };

  return (
    <View style={styles.topBar}>
      <View style={styles.leftGroup}>
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [styles.navCircle, pressed && { opacity: 0.7 }]}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={18} color={Palette.white} />
        </Pressable>

        <Pressable
          onPress={handleForward}
          style={({ pressed }) => [styles.navCircle, pressed && { opacity: 0.7 }]}
          accessibilityLabel="Go forward"
        >
          <Ionicons name="chevron-forward" size={18} color={Palette.white} />
        </Pressable>

        {!pathname.startsWith('/search') && (
          <Pressable
            onPress={() => router.replace('/(tabs)/search')}
            style={({ pressed }) => [styles.quickSearchBtn, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="search" size={16} color="#121212" />
            <Text style={styles.quickSearchPlaceholder}>
              What do you want to listen to? (Ctrl+K)
            </Text>
          </Pressable>
        )}
      </View>

      <View style={styles.rightGroup}>
        <Pressable
          onPress={() => toggleRightPanel('lyrics')}
          style={[
            styles.iconPillBtn,
            rightPanelOpen && rightPanelTab === 'lyrics' && styles.iconPillBtnActive,
          ]}
          accessibilityLabel="Toggle Lyrics Panel"
        >
          <Ionicons
            name="musical-note"
            size={15}
            color={
              rightPanelOpen && rightPanelTab === 'lyrics' ? Palette.brandGreen : '#B3B3B3'
            }
          />
          <Text
            style={[
              styles.iconPillText,
              rightPanelOpen && rightPanelTab === 'lyrics' && { color: Palette.brandGreen },
            ]}
          >
            Lyrics
          </Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/stats' as never)}
          style={styles.circleAction}
          accessibilityLabel="Listening stats"
        >
          <Ionicons name="stats-chart-outline" size={17} color={Palette.white} />
        </Pressable>

        <Pressable
          onPress={() => router.push('/settings')}
          style={styles.circleAction}
          accessibilityLabel="Settings"
        >
          <Ionicons name="settings-outline" size={17} color={Palette.white} />
        </Pressable>

        <Pressable
          onPress={() => router.push('/profile')}
          style={({ pressed }) => [styles.profilePill, pressed && { opacity: 0.82 }]}
          accessibilityLabel="Open profile"
        >
          <ProfileAvatar size={26} onPress={() => router.push('/profile')} />
          <Text style={styles.profileName} numberOfLines={1}>
            {profile.name}
          </Text>
          <Ionicons name="chevron-down" size={14} color={Palette.white} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    height: 64,
    paddingHorizontal: Spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(18,18,18,0.88)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
    zIndex: 10,
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  navCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickSearchBtn: {
    marginLeft: 8,
    height: 36,
    maxWidth: 340,
    flex: 1,
    backgroundColor: Palette.white,
    borderRadius: Radii.pill,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickSearchPlaceholder: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#535353',
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 12,
  },
  iconPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    height: 32,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  iconPillBtnActive: {
    backgroundColor: 'rgba(29,185,84,0.16)',
  },
  iconPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#B3B3B3',
  },
  circleAction: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#000000',
    borderRadius: Radii.pill,
    paddingLeft: 3,
    paddingRight: 10,
    paddingVertical: 3,
    maxWidth: 180,
  },
  profileName: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: Palette.white,
  },
});
