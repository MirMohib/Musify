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
import { useAppUpdateStore } from '@/store/useAppUpdateStore';
import { useAppTheme } from '@/store/useSettingsStore';

/** Non-intrusive floating prompt shown when an OTA update is ready or failed to download. */
export function AppUpdateBanner() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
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
      style={[styles.container, { top: insets.top + Spacing.sm }]}
    >
      <View
        style={[
          styles.card,
          Shadows.card,
          {
            backgroundColor: theme.surfaceElevated,
            borderColor: isError ? Palette.danger : Palette.brandGreen,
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
            <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
            <Text
              numberOfLines={2}
              style={[styles.subtitle, { color: theme.textSecondary }]}
            >
              {subtitle}
            </Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <Pressable
            testID="ota-dismiss-button"
            disabled={isDownloading}
            onPress={dismissBanner}
            style={({ pressed }) => [
              styles.laterBtn,
              { borderColor: theme.border },
              (pressed || isDownloading) && { opacity: 0.5 },
            ]}
          >
            <Text style={[styles.laterText, { color: theme.textSecondary }]}>
              {isError ? 'Dismiss' : 'Later'}
            </Text>
          </Pressable>

          <Pressable
            testID="ota-apply-button"
            disabled={isDownloading}
            onPress={() => {
              applyUpdate().catch(() => {});
            }}
            style={({ pressed }) => [
              styles.updateBtn,
              {
                backgroundColor: isError ? Palette.danger : Palette.brandGreen,
              },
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
  container: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    zIndex: 50,
  },
  card: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    lineHeight: 20,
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
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  laterText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
  },
  updateBtn: {
    minWidth: 108,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
  },
});
