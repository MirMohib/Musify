import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FontFamily, Palette, Radii, Shadows, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useAppUpdateStore } from '@/store/useAppUpdateStore';
import { useRemoteConfigStore } from '@/store/useRemoteConfigStore';
import { useAppTheme } from '@/store/useSettingsStore';

const LEVEL_META = {
  info: { icon: 'megaphone-outline', color: '#338CED', soft: 'rgba(51, 140, 237, 0.18)' },
  success: { icon: 'checkmark-circle-outline', color: Palette.brandGreen, soft: 'rgba(30, 215, 96, 0.18)' },
  warning: { icon: 'warning-outline', color: Palette.warning, soft: 'rgba(255, 164, 43, 0.18)' },
} as const;

/**
 * Announcement / maintenance notice controlled from the admin dashboard (remote config).
 * Maintenance notices can't be dismissed; announcements can (remembered per announcement).
 */
export function RemoteNoticeBanner() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useIsDesktop();
  const config = useRemoteConfigStore((s) => s.config);
  const dismissedId = useRemoteConfigStore((s) => s.dismissedAnnouncementId);
  const dismissAnnouncement = useRemoteConfigStore((s) => s.dismissAnnouncement);
  const updateBannerVisible = useAppUpdateStore((s) => s.bannerVisible);

  if (updateBannerVisible) return null;

  const maintenance = config.maintenance.enabled;
  const ann = config.announcement;
  const showAnnouncement = !maintenance && ann.enabled && ann.id !== dismissedId;
  if (!maintenance && !showAnnouncement) return null;

  const meta = maintenance ? LEVEL_META.warning : LEVEL_META[ann.level];
  const title = maintenance ? 'Maintenance' : ann.title || 'Announcement';
  const message = maintenance ? config.maintenance.message : ann.message;
  const linkUrl = !maintenance ? ann.linkUrl : null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        isDesktop ? styles.containerDesktop : styles.containerMobile,
        !isDesktop && { top: insets.top + Spacing.sm },
      ]}
    >
      <View
        accessibilityRole="alert"
        style={[
          styles.card,
          Shadows.card,
          {
            backgroundColor: isDesktop ? '#282828' : theme.surfaceElevated,
            borderColor: meta.color,
          },
        ]}
      >
        <View style={[styles.iconBadge, { backgroundColor: meta.soft }]}>
          <Ionicons name={meta.icon} size={19} color={meta.color} />
        </View>
        <View style={styles.textWrap}>
          <Text style={[styles.title, { color: isDesktop ? Palette.white : theme.text }]}>
            {title}
          </Text>
          {message ? (
            <Text
              numberOfLines={4}
              style={[styles.message, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}
            >
              {message}
            </Text>
          ) : null}
          {linkUrl ? (
            <Pressable
              onPress={() => {
                Linking.openURL(linkUrl).catch(() => {});
              }}
              hitSlop={6}
              style={styles.linkBtn}
            >
              <Text style={[styles.linkText, { color: meta.color }]}>{ann.linkLabel}</Text>
              <Ionicons name="open-outline" size={13} color={meta.color} />
            </Pressable>
          ) : null}
        </View>
        {!maintenance && (
          <Pressable
            onPress={() => {
              dismissAnnouncement().catch(() => {});
            }}
            hitSlop={10}
            accessibilityLabel="Dismiss announcement"
          >
            <Ionicons name="close" size={18} color="#9E9E9E" />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  containerMobile: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    zIndex: 45,
  },
  containerDesktop: {
    position: 'absolute',
    top: 72,
    right: 20,
    width: 384,
    maxWidth: '90%',
    zIndex: 85,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: Radii.xl,
    borderWidth: 1,
    padding: Spacing.md,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    lineHeight: 19,
  },
  message: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    lineHeight: 17,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  linkText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
  },
});
