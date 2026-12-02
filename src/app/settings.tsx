import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DockedMiniPlayerFooter } from '@/components/DockedMiniPlayerFooter';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import {
  exportLibraryBackup,
  importLibraryBackupFromFile,
} from '@/services/storage/backup';
import { getAppUpdateMetadata } from '@/services/updates/appUpdateService';
import { useAppUpdateStore } from '@/store/useAppUpdateStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';
import type { AudioQuality, ThemeMode } from '@/types/music';
import { formatBytes } from '@/utils/format';
import { sanitizeCustomApiBaseUrl } from '@/utils/security';

const QUALITIES: AudioQuality[] = ['low', 'normal', 'high', 'lossless'];
const THEMES: { id: ThemeMode; label: string }[] = [
  { id: 'dark', label: 'Dark (Figma)' },
  { id: 'amoled', label: 'AMOLED Black' },
  { id: 'light', label: 'Light' },
];
const STORAGE_LIMITS_MB = [512, 1024, 2048, 5120];

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();

  const settings = useSettingsStore((s) => s.settings);
  const profile = useSettingsStore((s) => s.profile);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const resetToOnboarding = useSettingsStore((s) => s.resetToOnboarding);
  const authUser = useAuthStore((s) => s.user);
  const isSyncing = useAuthStore((s) => s.isSyncing);
  const lastSyncedAt = useAuthStore((s) => s.lastSyncedAt);
  const syncNow = useAuthStore((s) => s.syncNow);
  const signOut = useAuthStore((s) => s.signOut);
  const totalBytesUsed = useDownloadStore((s) => s.totalBytesUsed);
  const updateStatus = useAppUpdateStore((s) => s.status);
  const checkManually = useAppUpdateStore((s) => s.checkManually);
  const applyUpdate = useAppUpdateStore((s) => s.applyUpdate);
  const updateMeta = getAppUpdateMetadata();
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customUrlDraft, setCustomUrlDraft] = useState(settings.customApiUrl);
  const [customAllowDlDraft, setCustomAllowDlDraft] = useState(settings.customApiDownloadable);

  const openCustomServerModal = () => {
    setCustomUrlDraft(settings.customApiUrl);
    setCustomAllowDlDraft(settings.customApiDownloadable);
    setCustomModalOpen(true);
  };

  const saveCustomServer = async () => {
    const sanitized = sanitizeCustomApiBaseUrl(customUrlDraft);
    if (sanitized === null) {
      Alert.alert(
        'Invalid URL',
        'Enter a valid http:// or https:// base URL (without query parameters or embedded credentials).'
      );
      return;
    }
    await updateSettings({
      customApiUrl: sanitized,
      customApiDownloadable: customAllowDlDraft,
    });
    setCustomModalOpen(false);
    if (!settings.offlineOnly) {
      useLibraryStore.getState().refreshDiscovery().catch(() => {});
    }
  };

  const clearCustomServer = async () => {
    setCustomUrlDraft('');
    await updateSettings({ customApiUrl: '' });
    setCustomModalOpen(false);
    if (!settings.offlineOnly) {
      useLibraryStore.getState().refreshDiscovery().catch(() => {});
    }
  };

  const cycleQuality = (kind: 'audioQuality' | 'downloadQuality') => {
    const current = settings[kind];
    const next = QUALITIES[(QUALITIES.indexOf(current) + 1) % QUALITIES.length];
    updateSettings({ [kind]: next });
  };

  const cycleTheme = () => {
    const idx = THEMES.findIndex((t) => t.id === settings.themeMode);
    const next = THEMES[(idx + 1) % THEMES.length];
    updateSettings({ themeMode: next.id });
  };

  const cycleStorageLimit = () => {
    const idx = STORAGE_LIMITS_MB.indexOf(settings.maxDownloadStorageMb);
    const next = STORAGE_LIMITS_MB[(idx + 1) % STORAGE_LIMITS_MB.length];
    updateSettings({ maxDownloadStorageMb: next });
  };

  const currentThemeLabel =
    THEMES.find((t) => t.id === settings.themeMode)?.label ?? 'Dark';

  const appUpdatesSubtitle = (() => {
    if (updateStatus === 'checking') return 'Checking for updates...';
    if (updateStatus === 'downloading') return 'Downloading & installing update...';
    if (updateStatus === 'available') return 'New update ready · Tap to install';
    const patchLabel = updateMeta.shortUpdateId
      ? `OTA ${updateMeta.shortUpdateId}`
      : updateMeta.enabled
        ? 'Embedded build'
        : 'OTA unlinked';
    const channelLabel = updateMeta.channel ? ` · ${updateMeta.channel}` : '';
    return `v${updateMeta.appVersion} · ${patchLabel}${channelLabel} · Tap to check`;
  })();

  const handleCheckUpdates = async () => {
    if (settings.offlineOnly) {
      Alert.alert(
        'Offline Only Mode',
        'Disable "Offline only" to check for over-the-air app updates.',
      );
      return;
    }
    if (updateStatus === 'downloading' || updateStatus === 'checking') {
      return;
    }

    const res = await checkManually();
    if (res.status === 'available') {
      Alert.alert(
        'Update Available',
        'A newer version of Musify is available. Download and restart now?',
        [
          { text: 'Later', style: 'cancel' },
          {
            text: 'Update Now',
            onPress: () => {
              applyUpdate().catch(() => {});
            },
          },
        ],
      );
      return;
    }

    if (res.status === 'up-to-date') {
      const patchNote = updateMeta.shortUpdateId
        ? ` (OTA ${updateMeta.shortUpdateId})`
        : '';
      Alert.alert(
        'Musify Is Up to Date',
        `Running v${updateMeta.appVersion}${patchNote}.\n\n${res.message}`,
      );
      return;
    }

    Alert.alert(
      res.status === 'disabled' ? 'OTA Setup Required' : 'Update Check Failed',
      res.message,
    );
  };

  type SettingRow = {
    icon: keyof typeof Ionicons.glyphMap;
    iconColor?: string;
    label: string;
    value?: string;
    onPress: () => void;
    toggle?: boolean;
    toggleValue?: boolean;
    onToggle?: (v: boolean) => void;
  };

  const sections: { title: string; items: SettingRow[] }[] = [
    {
      title: 'Account & Cloud Sync',
      items: authUser
        ? [
            {
              icon: 'cloud-done-outline',
              iconColor: Palette.brandGreen,
              label: authUser.email || 'Signed-in Account',
              value: isSyncing
                ? 'Syncing your library with cloud...'
                : lastSyncedAt
                  ? `Synced · Tap to sync now`
                  : 'Connected · Tap to sync now',
              onPress: () => {
                void syncNow();
              },
            },
            {
              icon: 'log-out-outline',
              label: 'Sign Out',
              value: 'Keep downloaded & local songs on this device',
              onPress: () =>
                Alert.alert(
                  'Sign Out',
                  `Sign out of ${authUser.email}? Your downloaded & local music will stay safe on this device.`,
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Sign Out',
                      style: 'destructive',
                      onPress: () => {
                        void signOut();
                      },
                    },
                  ]
                ),
            },
          ]
        : [
            {
              icon: 'log-in-outline',
              iconColor: Palette.brandGreen,
              label: 'Sign In or Create Account',
              value: 'Sync playlists, liked songs & artists across Mobile & Desktop',
              onPress: () => router.push('/auth' as never),
            },
          ],
    },
    {
      title: 'Playback',
      items: [
        {
          icon: 'musical-notes-outline',
          label: 'Audio Quality',
          value: `Streaming: ${settings.audioQuality.toUpperCase()}`,
          onPress: () => cycleQuality('audioQuality'),
        },
        {
          icon: 'infinite',
          iconColor: Palette.brandGreen,
          label: 'Autoplay Similar Songs',
          value: 'Keep Endless Mix playing when queue ends',
          toggle: true,
          toggleValue: settings.autoplaySimilar,
          onToggle: (v) => updateSettings({ autoplaySimilar: v }),
          onPress: () => updateSettings({ autoplaySimilar: !settings.autoplaySimilar }),
        },
        {
          icon: 'shield-checkmark-outline',
          label: 'Explicit Content',
          toggle: true,
          toggleValue: settings.explicitContent,
          onToggle: (v) => updateSettings({ explicitContent: v }),
          onPress: () => updateSettings({ explicitContent: !settings.explicitContent }),
        },
        {
          icon: 'list-outline',
          label: 'Playback Queue',
          onPress: () => router.push('/queue'),
        },
        {
          icon: 'phone-portrait-outline',
          label: 'Devices',
          value: 'Output & Group Session',
          onPress: () => router.push('/devices'),
        },
      ],
    },
    {
      title: 'Downloads & Storage',
      items: [
        {
          icon: 'cloud-offline-outline',
          iconColor: settings.offlineOnly ? Palette.brandGreen : undefined,
          label: 'Offline only',
          value: 'Play downloaded & device music only',
          toggle: true,
          toggleValue: settings.offlineOnly,
          onToggle: (v) => updateSettings({ offlineOnly: v }),
          onPress: () => updateSettings({ offlineOnly: !settings.offlineOnly }),
        },
        {
          icon: 'arrow-down-circle-outline',
          label: 'Download Quality',
          value: settings.downloadQuality.toUpperCase(),
          onPress: () => cycleQuality('downloadQuality'),
        },
        {
          icon: 'folder-outline',
          label: 'Storage & Downloads',
          value: `${formatBytes(totalBytesUsed)} used · Limit ${settings.maxDownloadStorageMb} MB`,
          onPress: () => router.push('/downloads'),
        },
        {
          icon: 'save-outline',
          label: 'Download Location',
          value: settings.downloadLocation === 'documents' ? 'App Documents' : 'App Cache',
          onPress: () =>
            updateSettings({
              downloadLocation:
                settings.downloadLocation === 'documents' ? 'cache' : 'documents',
            }),
        },
        {
          icon: 'speedometer-outline',
          label: 'Max Download Storage Limit',
          value: `${settings.maxDownloadStorageMb} MB (tap to change)`,
          onPress: cycleStorageLimit,
        },
        {
          icon: 'cellular-outline',
          label: 'Data Saver',
          toggle: true,
          toggleValue: settings.dataSaver,
          onToggle: (v) => updateSettings({ dataSaver: v }),
          onPress: () => updateSettings({ dataSaver: !settings.dataSaver }),
        },
      ],
    },
    {
      title: 'Appearance',
      items: [
        {
          icon: 'color-palette-outline',
          label: 'Theme',
          value: currentThemeLabel,
          onPress: cycleTheme,
        },
      ],
    },
    {
      title: 'Server & Library',
      items: [
        {
          icon: 'server-outline',
          iconColor: settings.customApiUrl ? Palette.brandGreen : undefined,
          label: 'Custom Audio Server',
          value: settings.customApiUrl
            ? `${settings.customApiUrl} · ${settings.customApiDownloadable ? 'Downloads on' : 'Stream only'}`
            : 'Not configured (tap to set REST API URL)',
          onPress: openCustomServerModal,
        },
        {
          icon: 'download-outline',
          label: 'Export Library Backup',
          value: 'Save playlists, likes & settings to JSON',
          onPress: async () => {
            try {
              const res = await exportLibraryBackup();
              if (!res.canceled) {
                Alert.alert(
                  'Backup Saved',
                  `Exported ${res.playlistsCount} playlist(s) and ${res.likedCount} liked song(s).`
                );
              }
            } catch (err) {
              Alert.alert(
                'Export Failed',
                err instanceof Error ? err.message : 'Unable to export backup.'
              );
            }
          },
        },
        {
          icon: 'push-outline',
          label: 'Restore Library Backup',
          value: 'Import playlists, likes & settings from JSON',
          onPress: async () => {
            try {
              const res = await importLibraryBackupFromFile();
              if (!res.canceled) {
                if (!settings.offlineOnly) {
                  useLibraryStore.getState().refreshDiscovery().catch(() => {});
                }
                Alert.alert(
                  'Backup Restored',
                  `Imported ${res.playlistsImported} playlist(s) and ${res.likedImported} liked song(s).`
                );
              }
            } catch (err) {
              Alert.alert(
                'Restore Failed',
                err instanceof Error ? err.message : 'Unable to restore backup.'
              );
            }
          },
        },
        {
          icon: 'person-circle-outline',
          label: 'Local Profile & Welcome Setup',
          value: profile.isGuest
            ? 'Guest session (stored on device)'
            : `${profile.name} · Stored locally`,
          onPress: () =>
            Alert.alert('Local Profile', `Using local profile "${profile.name}".`, [
              {
                text: 'Edit Profile',
                onPress: () => router.push('/profile'),
              },
              {
                text: 'Replay Setup',
                onPress: async () => {
                  await resetToOnboarding();
                  router.replace('/onboarding/start');
                },
              },
              { text: 'Close', style: 'cancel' },
            ]),
        },
      ],
    },
    {
      title: 'App & Updates',
      items: [
        {
          icon: 'cloud-download-outline',
          iconColor: Palette.brandGreen,
          label: 'App Updates',
          value: appUpdatesSubtitle,
          onPress: handleCheckUpdates,
        },
      ],
    },
  ];

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      {!isDesktop && (
        <View
          style={[
            styles.headerBar,
            {
              paddingTop: insets.top + 8,
              backgroundColor: theme.surfaceElevated,
            },
          ]}
        >
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Settings</Text>
          <View style={{ width: 24 }} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[
          styles.list,
          isDesktop && { maxWidth: 820, width: '100%', alignSelf: 'center', paddingTop: Spacing.lg },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {isDesktop && (
          <Text style={[styles.desktopPageTitle, { color: theme.text }]}>Settings</Text>
        )}
        <Pressable
          onPress={() => router.push('/profile')}
          style={[styles.profileRow, { backgroundColor: theme.surfaceElevated }]}
        >
          <ProfileAvatar size={56} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.profileName, { color: theme.text }]}>{profile.name}</Text>
            <Text style={[styles.profileSub, { color: theme.textSecondary }]}>
              View Profile
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={theme.textSecondary} />
        </Pressable>

        {sections.map((section) => (
          <View key={section.title} style={styles.sectionWrap}>
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
              {section.title}
            </Text>
            <View style={[styles.sectionCard, { backgroundColor: theme.surfaceElevated }]}>
              {section.items.map((row, idx) => (
                <Pressable
                  key={row.label}
                  onPress={row.onPress}
                  style={({ pressed }) => [
                    styles.row,
                    idx < section.items.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: theme.border,
                    },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <View
                    style={[
                      styles.rowIconBadge,
                      { backgroundColor: theme.surface },
                    ]}
                  >
                    <Ionicons
                      name={row.icon}
                      size={18}
                      color={row.iconColor ?? theme.text}
                    />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowLabel, { color: theme.text }]}>{row.label}</Text>
                    {row.value && (
                      <Text style={[styles.rowValue, { color: theme.textSecondary }]}>
                        {row.value}
                      </Text>
                    )}
                  </View>

                  {row.toggle ? (
                    <Switch
                      value={Boolean(row.toggleValue)}
                      onValueChange={row.onToggle}
                      trackColor={{ false: '#555', true: Palette.brandGreen }}
                      thumbColor={Palette.white}
                    />
                  ) : (
                    <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
                  )}
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>

      <DockedMiniPlayerFooter />

      <Modal
        visible={customModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCustomModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surfaceElevated }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              Custom Audio Server
            </Text>
            <Text style={[styles.modalSub, { color: theme.textSecondary }]}>
              Enter a self-hosted REST API base URL implementing /search?q=, /trending, and
              /stream/{'{id}'}. Leave empty to disable.
            </Text>
            <TextInput
              value={customUrlDraft}
              onChangeText={setCustomUrlDraft}
              placeholder="https://music.example.com/api"
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={[
                styles.modalInput,
                { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface },
              ]}
            />
            <View style={styles.modalSwitchRow}>
              <Text style={[styles.modalSwitchLabel, { color: theme.text }]}>
                Allow Offline Downloads
              </Text>
              <Switch
                value={customAllowDlDraft}
                onValueChange={setCustomAllowDlDraft}
                trackColor={{ false: '#555', true: Palette.brandGreen }}
                thumbColor={Palette.white}
              />
            </View>
            <View style={styles.modalActions}>
              {settings.customApiUrl ? (
                <Pressable onPress={clearCustomServer} style={styles.modalBtn}>
                  <Text style={{ color: '#FF6B6B', fontFamily: FontFamily.semiBold }}>Clear</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => setCustomModalOpen(false)} style={styles.modalBtn}>
                <Text style={{ color: theme.textSecondary, fontFamily: FontFamily.semiBold }}>
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={saveCustomServer}
                style={[styles.modalSaveBtn, { backgroundColor: Palette.brandGreen }]}
              >
                <Text style={{ color: '#121212', fontFamily: FontFamily.bold }}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: 14,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
  },
  desktopPageTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 28,
    letterSpacing: -0.6,
    marginBottom: Spacing.md,
  },
  list: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: 28,
    gap: Spacing.lg,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.lg,
    borderRadius: Radii.xl,
    gap: 14,
  },
  profileName: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
  },
  profileSub: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    marginTop: 2,
  },
  sectionWrap: {
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    paddingHorizontal: 4,
  },
  sectionCard: {
    borderRadius: Radii.xl,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 13,
    gap: Spacing.md,
  },
  rowIconBadge: {
    width: 34,
    height: 34,
    borderRadius: Radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 15,
  },
  rowValue: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    marginTop: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
  modalCard: {
    borderRadius: 12,
    padding: Spacing.xl,
    gap: 12,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
  },
  modalSub: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 18,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: FontFamily.regular,
    fontSize: 14,
  },
  modalSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  modalSwitchLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 12,
    marginTop: 6,
  },
  modalBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  modalSaveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 20,
  },
});
