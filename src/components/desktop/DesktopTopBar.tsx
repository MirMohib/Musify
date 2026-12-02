import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProfileAvatar } from '@/components/ProfileAvatar';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useAuthStore } from '@/store/useAuthStore';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useSettingsStore } from '@/store/useSettingsStore';

export function DesktopTopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const onSearchPage = pathname.startsWith('/search');
  const profile = useSettingsStore((s) => s.profile);
  const offlineOnly = useSettingsStore((s) => s.settings.offlineOnly);
  const authUser = useAuthStore((s) => s.user);
  const isSyncing = useAuthStore((s) => s.isSyncing);

  const rightPanelOpen = useDesktopUiStore((s) => s.rightPanelOpen);
  const rightPanelTab = useDesktopUiStore((s) => s.rightPanelTab);
  const toggleRightPanel = useDesktopUiStore((s) => s.toggleRightPanel);
  const setCommandPaletteOpen = useDesktopUiStore((s) => s.setCommandPaletteOpen);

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
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
            styles.navCircle,
            hovered && styles.navCircleHover,
            pressed && { opacity: 0.72 },
          ]}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={17} color={Palette.white} />
        </Pressable>

        <Pressable
          onPress={handleForward}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
            styles.navCircle,
            hovered && styles.navCircleHover,
            pressed && { opacity: 0.72 },
          ]}
          accessibilityLabel="Go forward"
        >
          <Ionicons name="chevron-forward" size={17} color={Palette.white} />
        </Pressable>

        {/* Hide duplicate search bar when already on Explore & Search page */}
        {onSearchPage ? (
          <Pressable
            onPress={() => setCommandPaletteOpen(true)}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.commandQuickChip,
              hovered && styles.navCircleHover,
            ]}
            accessibilityLabel="Open quick command palette"
          >
            <Ionicons name="flash-outline" size={14} color={Palette.brandGreen} />
            <Text style={styles.commandQuickText}>Quick Jump</Text>
            <View style={styles.kbdBadge}>
              <Text style={styles.kbdText}>Ctrl K</Text>
            </View>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => setCommandPaletteOpen(true)}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.spotlightBar,
              hovered && styles.spotlightBarHover,
              pressed && { opacity: 0.9 },
            ]}
            accessibilityLabel="Open quick command search"
          >
            <Ionicons name="search" size={16} color="#9E9EA8" />
            <Text style={styles.spotlightPlaceholder} numberOfLines={1}>
              Search songs, artists, or jump anywhere...
            </Text>
            <View style={styles.kbdBadge}>
              <Text style={styles.kbdText}>Ctrl K</Text>
            </View>
          </Pressable>
        )}
      </View>

      <View style={styles.rightGroup}>
        {offlineOnly && (
          <View style={styles.offlineBadge}>
            <Ionicons name="cloud-offline-outline" size={13} color="#FBBF24" />
            <Text style={styles.offlineBadgeText}>Offline</Text>
          </View>
        )}

        <View style={styles.panelTabsWrap}>
          {(
            [
              { id: 'now-playing', icon: 'disc-outline', label: 'Studio' },
              { id: 'lyrics', icon: 'mic-outline', label: 'Lyrics' },
              { id: 'queue', icon: 'list-outline', label: 'Queue' },
            ] as const
          ).map((tab) => {
            const active = rightPanelOpen && rightPanelTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => toggleRightPanel(tab.id)}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.panelPill,
                  active && styles.panelPillActive,
                  hovered && !active && styles.panelPillHover,
                ]}
              >
                <Ionicons
                  name={tab.icon}
                  size={14}
                  color={active ? '#0A0A0E' : '#B8B8C2'}
                />
                <Text style={[styles.panelPillText, active && styles.panelPillTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => router.push('/stats' as never)}
          style={({ hovered }: { hovered?: boolean }) => [
            styles.circleAction,
            hovered && styles.navCircleHover,
          ]}
          accessibilityLabel="Listening recap"
        >
          <Ionicons name="stats-chart-outline" size={16} color="#D8D8E2" />
        </Pressable>

        <Pressable
          onPress={() => router.push('/settings')}
          style={({ hovered }: { hovered?: boolean }) => [
            styles.circleAction,
            hovered && styles.navCircleHover,
          ]}
          accessibilityLabel="Settings"
        >
          <Ionicons name="settings-outline" size={16} color="#D8D8E2" />
        </Pressable>

        {!authUser && (
          <Pressable
            onPress={() => router.push('/auth' as never)}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.signInPill,
              hovered && { backgroundColor: '#1ED760' },
              pressed && { opacity: 0.85 },
            ]}
            accessibilityLabel="Sign in to Musify Cloud"
          >
            <Ionicons name="cloud-outline" size={14} color="#09090D" />
            <Text style={styles.signInPillText}>Sign In</Text>
          </Pressable>
        )}

        <Pressable
          onPress={() => router.push('/profile')}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
            styles.profilePill,
            hovered && styles.profilePillHover,
            pressed && { opacity: 0.85 },
          ]}
          accessibilityLabel="Open profile"
        >
          <ProfileAvatar size={26} onPress={() => router.push('/profile')} />
          <Text style={styles.profileName} numberOfLines={1}>
            {profile.name}
          </Text>
          {authUser && (
            <Ionicons
              name={isSyncing ? 'sync-outline' : 'cloud-done'}
              size={13}
              color={Palette.brandGreen}
            />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    height: 60,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(16,16,20,0.92)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
    zIndex: 10,
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  navCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navCircleHover: {
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  spotlightBar: {
    marginLeft: 6,
    height: 38,
    maxWidth: 380,
    flex: 1,
    backgroundColor: '#1B1B22',
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    paddingLeft: 14,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  spotlightBarHover: {
    backgroundColor: '#23232C',
    borderColor: 'rgba(255,255,255,0.18)',
  },
  commandQuickChip: {
    marginLeft: 6,
    height: 32,
    paddingLeft: 11,
    paddingRight: 6,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.06)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  commandQuickText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#D1D1DA',
  },
  spotlightPlaceholder: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#9E9EA8',
  },
  kbdBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  kbdText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#BDBDC7',
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 12,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(251,191,36,0.14)',
  },
  offlineBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FBBF24',
  },
  panelTabsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1B1B22',
    borderRadius: Radii.pill,
    padding: 3,
    gap: 2,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  panelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  panelPillHover: {
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  panelPillActive: {
    backgroundColor: Palette.brandGreen,
  },
  panelPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#B8B8C2',
  },
  panelPillTextActive: {
    color: '#0A0A0E',
    fontFamily: FontFamily.bold,
  },
  circleAction: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  signInPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    height: 32,
    borderRadius: Radii.pill,
    backgroundColor: Palette.brandGreen,
  },
  signInPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#09090D',
  },
  profilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1B1B22',
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingLeft: 3,
    paddingRight: 11,
    paddingVertical: 3,
    maxWidth: 170,
  },
  profilePillHover: {
    backgroundColor: '#252530',
  },
  profileName: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: Palette.white,
  },
});
