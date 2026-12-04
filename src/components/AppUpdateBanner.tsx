import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  FontFamily,
  Palette,
  Radii,
  Shadows,
  Spacing,
} from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useAppUpdateStore } from '@/store/useAppUpdateStore';
import { useAppTheme } from '@/store/useSettingsStore';

/** Non-intrusive floating prompt shown when an OTA update is ready or failed to download. */
export function AppUpdateBanner() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useIsDesktop();
  const bannerVisible = useAppUpdateStore((s) => s.bannerVisible);
  const status = useAppUpdateStore((s) => s.status);
  const statusMessage = useAppUpdateStore((s) => s.statusMessage);
  const applyUpdate = useAppUpdateStore((s) => s.applyUpdate);
  const dismissBanner = useAppUpdateStore((s) => s.dismissBanner);

  if (!bannerVisible) {
    return null;
  }

  const isDownloading = status === 'downloading';
  const isError = status === 'error';
  const title = isDownloading
    ? 'Updating Musify...'
    : isError
      ? 'Update Failed'
      : 'Update Available';
  const subtitle = isDownloading
    ? 'Downloading the new version. Musify will restart automatically.'
    : statusMessage || 'A new version of Musify is ready with the latest improvements.';

  return (
    <View
      pointerEvents="box-none"
      style={[
        isDesktop ? styles.containerDesktop : styles.containerMobile,
        !isDesktop && { top: insets.top + Spacing.sm },
      ]}
    >
      <View
        style={[
          styles.card,
          isDesktop && styles.cardDesktop,
          Shadows.card,
          {
            backgroundColor: isDesktop ? '#282828' : theme.surfaceElevated,
            borderColor: isError
              ? 'rgba(233, 20, 41, 0.55)'
              : isDesktop
                ? 'rgba(30, 215, 96, 0.4)'
                : Palette.brandGreen,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <View
            style={[
              styles.iconBadge,
              {
                backgroundColor: isError
                  ? 'rgba(233, 20, 41, 0.18)'
                  : 'rgba(30, 215, 96, 0.18)',
              },
            ]}
          >
            <Ionicons
              name={isError ? 'alert-circle-outline' : 'cloud-download-outline'}
              size={20}
              color={isError ? Palette.danger : Palette.brandGreen}
            />
          </View>
          <View style={styles.textWrap}>
            <Text style={[styles.title, { color: isDesktop ? Palette.white : theme.text }]}>
              {title}
            </Text>
            <Text
              numberOfLines={2}
              style={[styles.subtitle, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}
            >
              {subtitle}
            </Text>
          </View>
          {isDesktop && !isDownloading && (
            <Pressable
              onPress={dismissBanner}
              hitSlop={8}
              accessibilityLabel="Close update notification"
            >
              <Ionicons name="close" size={18} color="#9E9E9E" />
            </Pressable>
          )}
        </View>

        <View style={styles.actionsRow}>
          <Pressable
            testID="ota-dismiss-button"
            disabled={isDownloading}
            onPress={dismissBanner}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.laterBtn,
              { borderColor: isDesktop ? 'rgba(255,255,255,0.2)' : theme.border },
              hovered && { borderColor: Palette.white },
              (pressed || isDownloading) && { opacity: 0.5 },
            ]}
          >
            <Text style={[styles.laterText, { color: isDesktop ? '#E5E5E5' : theme.textSecondary }]}>
              {isError ? 'Dismiss' : 'Later'}
            </Text>
          </Pressable>

          <Pressable
            testID="ota-apply-button"
            disabled={isDownloading}
            onPress={() => {
              applyUpdate().catch(() => {});
            }}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.updateBtn,
              {
                backgroundColor: isError ? Palette.danger : Palette.brandGreen,
              },
              hovered && !isError && { backgroundColor: '#3BE477' },
              pressed && { opacity: 0.85 },
            ]}
          >
            {isDownloading ? (
              <ActivityIndicator size="small" color={Palette.bgDarkest} />
            ) : (
              <Text
                style={[
                  styles.updateText,
                  { color: isError ? Palette.white : Palette.bgDarkest },
                ]}
              >
                {isError ? 'Retry' : 'Update Now'}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  containerMobile: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    zIndex: 50,
  },
  containerDesktop: {
    position: 'absolute',
    bottom: 92,
    right: 20,
    width: 384,
    maxWidth: '90%',
    zIndex: 90,
  },
  card: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  cardDesktop: {
    borderRadius: 10,
    padding: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    lineHeight: 19,
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    lineHeight: 17,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  laterBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  laterText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
  },
  updateBtn: {
    minWidth: 104,
    paddingHorizontal: 16,
    paddingVertical: 7.5,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
  },
});
