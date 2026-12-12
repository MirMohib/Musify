import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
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
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useRemoteConfigStore } from '@/store/useRemoteConfigStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';
import type { AudioQuality, ThemeMode } from '@/types/music';
import { formatBytes } from '@/utils/format';
import { sanitizeCustomApiBaseUrl } from '@/utils/security';

interface SelectOptionItem {
  value: string;
  label: string;
}

const QUALITY_LABELS: Record<AudioQuality, string> = {
  low: 'Low',
  normal: 'Automatic',
  high: 'High',
  lossless: 'Very high',
};

const QUALITY_OPTIONS: SelectOptionItem[] = [
  { value: 'normal', label: 'Automatic' },
  { value: 'low', label: 'Low' },
  { value: 'high', label: 'High' },
  { value: 'lossless', label: 'Very high' },
];

const THEMES: { id: ThemeMode; label: string }[] = [
  { id: 'dark', label: 'Dark' },
  { id: 'amoled', label: 'AMOLED Black' },
  { id: 'light', label: 'Light' },
];

const THEME_OPTIONS: SelectOptionItem[] = THEMES.map((t) => ({
  value: t.id,
  label: t.label,
}));

const STORAGE_LIMIT_OPTIONS: SelectOptionItem[] = [
  { value: '512', label: '512 MB' },
  { value: '1024', label: '1 GB (1024 MB)' },
  { value: '2048', label: '2 GB (2048 MB)' },
  { value: '5120', label: '5 GB (5120 MB)' },
];

const DOWNLOAD_LOCATION_OPTIONS: SelectOptionItem[] = [
  { value: 'documents', label: 'App Documents (Persistent)' },
  { value: 'cache', label: 'App Cache' },
];

interface ActiveDropdownState {
  key: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  selectedValue: string;
  options: SelectOptionItem[];
  onSelect: (value: string) => void;
}

function DesktopPillToggle({
  value,
  onChange,
  label,
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={[
        styles.pillSwitchTrack,
        { backgroundColor: value ? Palette.brandGreen : '#535353' },
      ]}
    >
      <View
        style={[
          styles.pillSwitchThumb,
          { transform: [{ translateX: value ? 18 : 2 }] },
        ]}
      />
    </Pressable>
  );
}

function DesktopSelectTrigger({
  rowKey,
  label,
  selectLabel,
  isOpen,
  onTrigger,
}: {
  rowKey: string;
  label: string;
  selectLabel: string;
  isOpen: boolean;
  onTrigger: (rect: { x: number; y: number; width: number; height: number }) => void;
}) {
  const boxRef = useRef<React.ComponentRef<typeof View> | null>(null);

  const handlePress = () => {
    const node = boxRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x, y, width, height) => {
        onTrigger({ x, y, width, height });
      });
    } else {
      onTrigger({ x: 0, y: 0, width: 0, height: 0 });
    }
  };

  return (
    <View ref={boxRef} collapsable={false}>
      <Pressable
        key={rowKey}
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selectLabel}`}
        style={({ hovered }: { hovered?: boolean }) => [
          styles.desktopSelectBox,
          hovered && { backgroundColor: '#3E3E3E' },
          isOpen && styles.desktopSelectBoxOpen,
        ]}
      >
        <Text style={styles.desktopSelectText}>{selectLabel}</Text>
        <Ionicons
          name={isOpen ? 'chevron-up' : 'chevron-down'}
          size={15}
          color={isOpen ? Palette.white : '#B3B3B3'}
        />
      </Pressable>
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const settings = useSettingsStore((s) => s.settings);
  const managedApiUrl = useRemoteConfigStore((s) => s.config.musicApiUrl);
  const profile = useSettingsStore((s) => s.profile);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const resetToOnboarding = useSettingsStore((s) => s.resetToOnboarding);
  const authUser = useAuthStore((s) => s.user);
  const isSyncing = useAuthStore((s) => s.isSyncing);
  const lastSyncedAt = useAuthStore((s) => s.lastSyncedAt);
  const syncNow = useAuthStore((s) => s.syncNow);
  const signOut = useAuthStore((s) => s.signOut);
  const totalBytesUsed = useDownloadStore((s) => s.totalBytesUsed);
  const compactLibrary = useDesktopUiStore((s) => s.compactLibrary);
  const setCompactLibrary = useDesktopUiStore((s) => s.setCompactLibrary);

  const updateStatus = useAppUpdateStore((s) => s.status);
  const checkManually = useAppUpdateStore((s) => s.checkManually);
  const applyUpdate = useAppUpdateStore((s) => s.applyUpdate);
  const updateMeta = getAppUpdateMetadata();

  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customUrlDraft, setCustomUrlDraft] = useState(settings.customApiUrl);
  const [customAllowDlDraft, setCustomAllowDlDraft] = useState(settings.customApiDownloadable);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeDropdown, setActiveDropdown] = useState<ActiveDropdownState | null>(null);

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

  const currentThemeLabel =
    THEMES.find((t) => t.id === settings.themeMode)?.label ?? 'Dark';

  const storageLimitLabel =
    STORAGE_LIMIT_OPTIONS.find((o) => o.value === String(settings.maxDownloadStorageMb))
      ?.label ?? `${settings.maxDownloadStorageMb} MB`;

  const appUpdatesSubtitle = (() => {
    if (updateStatus === 'checking') return 'Checking for updates...';
    if (updateStatus === 'downloading') return 'Downloading & installing update...';
    if (updateStatus === 'available') return 'New update ready · Click to install';
    const patchLabel = updateMeta.shortUpdateId
      ? `OTA ${updateMeta.shortUpdateId}`
      : updateMeta.enabled
        ? 'Embedded build'
        : 'OTA unlinked';
    const channelLabel = updateMeta.channel ? ` · ${updateMeta.channel}` : '';
    return `v${updateMeta.appVersion} · ${patchLabel}${channelLabel}`;
  })();

  const handleCheckUpdates = async () => {
    if (settings.offlineOnly) {
      Alert.alert(
        'Offline Only Mode',
        'Disable "Offline only" to check for over-the-air app updates.'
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
        ]
      );
      return;
    }

    if (res.status === 'up-to-date') {
      const patchNote = updateMeta.shortUpdateId
        ? ` (OTA ${updateMeta.shortUpdateId})`
        : '';
      Alert.alert(
        'Musify Is Up to Date',
        `Running v${updateMeta.appVersion}${patchNote}.\n\n${res.message}`
      );
      return;
    }

    Alert.alert(
      res.status === 'disabled' ? 'OTA Setup Required' : 'Update Check Failed',
      res.message
    );
  };

  const openMobileSelectModal = (
    key: string,
    title: string,
    selectedValue: string,
    options: SelectOptionItem[],
    onSelect: (value: string) => void
  ) => {
    setActiveDropdown({
      key,
      title,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      selectedValue,
      options,
      onSelect,
    });
  };

  const dropdownOverlay = (
    <Modal
      visible={Boolean(activeDropdown)}
      transparent
      animationType="none"
      onRequestClose={() => setActiveDropdown(null)}
    >
      {activeDropdown ? (
        <View style={styles.dropdownPortalRoot}>
          <Pressable
            style={styles.dropdownBackdrop}
            onPress={() => setActiveDropdown(null)}
            accessibilityLabel="Close menu"
          />

          {activeDropdown.width > 0 && isDesktop ? (
            (() => {
              const menuWidth = Math.max(activeDropdown.width, 184);
              const estHeight = activeDropdown.options.length * 40 + 8;
              const openUpward =
                activeDropdown.y + activeDropdown.height + estHeight + 16 > windowHeight;
              const top = openUpward
                ? Math.max(12, activeDropdown.y - estHeight - 4)
                : activeDropdown.y + activeDropdown.height + 4;
              const left = Math.max(
                12,
                Math.min(
                  windowWidth - menuWidth - 12,
                  activeDropdown.x + activeDropdown.width - menuWidth
                )
              );

              return (
                <View
                  style={[
                    styles.desktopDropdownMenu,
                    {
                      top,
                      left,
                      width: menuWidth,
                    },
                  ]}
                >
                  {activeDropdown.options.map((opt) => {
                    const selected = opt.value === activeDropdown.selectedValue;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => {
                          activeDropdown.onSelect(opt.value);
                          setActiveDropdown(null);
                        }}
                        style={({ hovered }: { hovered?: boolean }) => [
                          styles.desktopDropdownOption,
                          hovered && styles.desktopDropdownOptionHover,
                        ]}
                      >
                        <Text
                          style={[
                            styles.desktopDropdownOptionText,
                            selected && styles.desktopDropdownOptionTextActive,
                          ]}
                        >
                          {opt.label}
                        </Text>
                        {selected && (
                          <Ionicons
                            name="checkmark"
                            size={16}
                            color={Palette.brandGreen}
                          />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              );
            })()
          ) : (
            <View
              style={[
                styles.mobilePickerCard,
                { backgroundColor: isDesktop ? '#282828' : theme.surfaceElevated },
              ]}
            >
              <Text
                style={[
                  styles.mobilePickerTitle,
                  { color: isDesktop ? Palette.white : theme.text },
                ]}
              >
                {activeDropdown.title}
              </Text>
              {activeDropdown.options.map((opt) => {
                const selected = opt.value === activeDropdown.selectedValue;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      activeDropdown.onSelect(opt.value);
                      setActiveDropdown(null);
                    }}
                    style={({ pressed }) => [
                      styles.mobilePickerOption,
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.mobilePickerOptionText,
                        {
                          color: selected
                            ? Palette.brandGreen
                            : isDesktop
                              ? Palette.white
                              : theme.text,
                          fontFamily: selected ? FontFamily.bold : FontFamily.medium,
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {selected && (
                      <Ionicons name="checkmark" size={18} color={Palette.brandGreen} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      ) : null}
    </Modal>
  );

  const customServerModal = (
    <Modal
      visible={customModalOpen}
      transparent
      animationType="fade"
      onRequestClose={() => setCustomModalOpen(false)}
    >
      <View style={styles.modalBackdrop}>
        <View
          style={[
            styles.modalCard,
            { backgroundColor: isDesktop ? '#282828' : theme.surfaceElevated },
          ]}
        >
          <Text style={[styles.modalTitle, { color: Palette.white }]}>
            Custom Audio Server
          </Text>
          <Text style={[styles.modalSub, { color: '#B3B3B3' }]}>
            Enter a self-hosted REST API base URL implementing /search?q=, /trending, and
            /stream/{'{id}'}. Leave empty to disable.
          </Text>
          <TextInput
            value={customUrlDraft}
            onChangeText={setCustomUrlDraft}
            placeholder="https://music.example.com/api"
            placeholderTextColor="#8E8E8E"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={[
              styles.modalInput,
              {
                color: Palette.white,
                borderColor: 'rgba(255,255,255,0.16)',
                backgroundColor: '#3E3E3E',
              },
            ]}
          />
          <View style={styles.modalSwitchRow}>
            <Text style={[styles.modalSwitchLabel, { color: Palette.white }]}>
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
              <Text style={{ color: '#B3B3B3', fontFamily: FontFamily.semiBold }}>
                Cancel
              </Text>
            </Pressable>
            <Pressable
              onPress={saveCustomServer}
              style={[styles.modalSaveBtn, { backgroundColor: Palette.brandGreen }]}
            >
              <Text style={{ color: '#000000', fontFamily: FontFamily.bold }}>Save</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );

  type DesktopRowItem = {
    key: string;
    label: string;
    helper?: string;
    kind: 'toggle' | 'select' | 'button';
    toggleValue?: boolean;
    onToggle?: (v: boolean) => void;
    selectLabel?: string;
    selectedValue?: string;
    options?: SelectOptionItem[];
    onSelect?: (val: string) => void;
    buttonLabel?: string;
    externalIcon?: boolean;
    onPress?: () => void;
  };

  const desktopSections: { title: string; rows: DesktopRowItem[] }[] = (() => {
    const all: { title: string; rows: DesktopRowItem[] }[] = [
      {
        title: 'Account',
        rows: [
          {
            key: 'account-login',
            label: authUser
              ? `Signed in as ${authUser.email}`
              : 'Edit login methods and cloud synchronization',
            kind: 'button',
            buttonLabel: authUser ? (isSyncing ? 'Syncing' : 'Sync') : 'Edit',
            externalIcon: !authUser,
            onPress: () => {
              if (authUser) {
                void syncNow();
              } else {
                router.push('/auth' as never);
              }
            },
          },
          {
            key: 'account-profile',
            label: `Profile (${profile.name})`,
            kind: 'button',
            buttonLabel: 'Open',
            onPress: () => router.push('/profile'),
          },
        ],
      },
      {
        title: 'Explicit content',
        rows: [
          {
            key: 'explicit',
            label: 'Allow explicit content',
            helper:
              'Explicit content (labeled with the E tag) is playable. When off, explicit music is skipped.',
            kind: 'toggle',
            toggleValue: settings.explicitContent,
            onToggle: (v) => void updateSettings({ explicitContent: v }),
          },
        ],
      },
      {
        title: 'Autoplay',
        rows: [
          {
            key: 'autoplay',
            label:
              "Enjoy nonstop listening. When your audio ends, we'll play you something similar",
            kind: 'toggle',
            toggleValue: settings.autoplaySimilar,
            onToggle: (v) => void updateSettings({ autoplaySimilar: v }),
          },
        ],
      },
      {
        title: 'Audio quality',
        rows: [
          {
            key: 'stream-quality',
            label: 'Streaming quality',
            kind: 'select',
            selectLabel: QUALITY_LABELS[settings.audioQuality],
            selectedValue: settings.audioQuality,
            options: QUALITY_OPTIONS,
            onSelect: (val) => void updateSettings({ audioQuality: val as AudioQuality }),
          },
          {
            key: 'download-quality',
            label: 'Download',
            kind: 'select',
            selectLabel: QUALITY_LABELS[settings.downloadQuality],
            selectedValue: settings.downloadQuality,
            options: QUALITY_OPTIONS,
            onSelect: (val) => void updateSettings({ downloadQuality: val as AudioQuality }),
          },
          {
            key: 'data-saver',
            label: 'Auto adjust quality / Data saver',
            kind: 'toggle',
            toggleValue: !settings.dataSaver,
            onToggle: (v) => void updateSettings({ dataSaver: !v }),
          },
        ],
      },
      {
        title: 'Your Library',
        rows: [
          {
            key: 'compact-lib',
            label: 'Use compact library layout',
            kind: 'toggle',
            toggleValue: compactLibrary,
            onToggle: setCompactLibrary,
          },
          {
            key: 'export-backup',
            label: 'Export playlists, liked songs, and settings as JSON',
            kind: 'button',
            buttonLabel: 'Export',
            onPress: () => {
              exportLibraryBackup()
                .then((res) => {
                  if (!res.canceled) {
                    Alert.alert(
                      'Backup Saved',
                      `Exported ${res.playlistsCount} playlist(s) and ${res.likedCount} liked song(s).`
                    );
                  }
                })
                .catch((err) =>
                  Alert.alert(
                    'Export Failed',
                    err instanceof Error ? err.message : 'Unable to export backup.'
                  )
                );
            },
          },
          {
            key: 'restore-backup',
            label: 'Restore library from JSON backup file',
            kind: 'button',
            buttonLabel: 'Restore',
            onPress: () => {
              importLibraryBackupFromFile()
                .then((res) => {
                  if (!res.canceled) {
                    Alert.alert(
                      'Backup Restored',
                      `Imported ${res.playlistsImported} playlist(s) and ${res.likedImported} liked song(s).`
                    );
                  }
                })
                .catch((err) =>
                  Alert.alert(
                    'Restore Failed',
                    err instanceof Error ? err.message : 'Unable to restore backup.'
                  )
                );
            },
          },
        ],
      },
      {
        title: 'Offline & Storage',
        rows: [
          {
            key: 'offline-only',
            label: 'Offline mode — Only play downloaded and local audio files',
            kind: 'toggle',
            toggleValue: settings.offlineOnly,
            onToggle: (v) => void updateSettings({ offlineOnly: v }),
          },
          {
            key: 'storage-limit',
            label: `Download storage limit (${formatBytes(totalBytesUsed)} used)`,
            kind: 'select',
            selectLabel: storageLimitLabel,
            selectedValue: String(settings.maxDownloadStorageMb),
            options: STORAGE_LIMIT_OPTIONS,
            onSelect: (val) => void updateSettings({ maxDownloadStorageMb: Number(val) }),
          },
        ],
      },
      {
        title: 'Display & Server',
        rows: [
          {
            key: 'theme',
            label: 'Choose theme',
            kind: 'select',
            selectLabel: currentThemeLabel,
            selectedValue: settings.themeMode,
            options: THEME_OPTIONS,
            onSelect: (val) => void updateSettings({ themeMode: val as ThemeMode }),
          },
          {
            key: 'custom-api',
            label: settings.customApiUrl
              ? `Custom Audio Server (${settings.customApiUrl})`
              : managedApiUrl
                ? 'Music server — Musify server (tap Edit to use your own)'
                : 'Custom Audio Server — Connect a self-hosted music API',
            kind: 'button',
            buttonLabel: 'Edit',
            onPress: openCustomServerModal,
          },
          {
            key: 'updates',
            label: `App updates (${appUpdatesSubtitle})`,
            kind: 'button',
            buttonLabel: 'Check',
            onPress: handleCheckUpdates,
          },
        ],
      },
    ];

    const q = searchQuery.trim().toLowerCase();
    if (!q) return all;
    return all
      .map((sec) => ({
        title: sec.title,
        rows: sec.rows.filter(
          (r) =>
            sec.title.toLowerCase().includes(q) ||
            r.label.toLowerCase().includes(q) ||
            Boolean(r.helper?.toLowerCase().includes(q))
        ),
      }))
      .filter((sec) => sec.rows.length > 0);
  })();

  // Minimal Spotify Desktop Settings Layout
  if (isDesktop) {
    return (
      <View style={[styles.root, { backgroundColor: '#121212' }]}>
        <ScrollView
          contentContainerStyle={styles.desktopScroll}
          showsVerticalScrollIndicator={false}
          onScrollBeginDrag={() => {
            if (activeDropdown) setActiveDropdown(null);
          }}
        >
          <View style={styles.desktopContainer}>
            {/* Header: Settings + Search Icon */}
            <View style={styles.desktopTopRow}>
              <Text style={styles.desktopTitle}>Settings</Text>

              {searchOpen ? (
                <View style={styles.desktopSearchBox}>
                  <Ionicons name="search-outline" size={16} color="#B3B3B3" />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Search in Settings"
                    placeholderTextColor="#8E8E8E"
                    autoFocus
                    style={styles.desktopSearchInput}
                  />
                  <Pressable
                    onPress={() => {
                      setSearchQuery('');
                      setSearchOpen(false);
                    }}
                    hitSlop={6}
                  >
                    <Ionicons name="close" size={16} color="#B3B3B3" />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  onPress={() => setSearchOpen(true)}
                  hitSlop={8}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.desktopSearchBtn,
                    hovered && { backgroundColor: '#1F1F1F' },
                  ]}
                  accessibilityLabel="Search settings"
                >
                  <Ionicons name="search-outline" size={20} color="#B3B3B3" />
                </Pressable>
              )}
            </View>

            {/* Minimal Flat Sections */}
            {desktopSections.map((section) => (
              <View key={section.title} style={styles.desktopSection}>
                <Text style={styles.desktopSectionHeading}>{section.title}</Text>

                {section.rows.map((row) => (
                  <View key={row.key} style={styles.desktopSettingRow}>
                    <View style={styles.desktopSettingLeft}>
                      <Text style={styles.desktopSettingLabel}>{row.label}</Text>
                      {row.helper && (
                        <Text style={styles.desktopSettingHelper}>{row.helper}</Text>
                      )}
                    </View>

                    {row.kind === 'toggle' ? (
                      <DesktopPillToggle
                        value={Boolean(row.toggleValue)}
                        onChange={(v) => row.onToggle?.(v)}
                        label={row.label}
                      />
                    ) : row.kind === 'select' ? (
                      <DesktopSelectTrigger
                        rowKey={row.key}
                        label={row.label}
                        selectLabel={row.selectLabel ?? ''}
                        isOpen={activeDropdown?.key === row.key}
                        onTrigger={(rect) => {
                          if (activeDropdown?.key === row.key) {
                            setActiveDropdown(null);
                            return;
                          }
                          if (!row.options || !row.onSelect) return;
                          setActiveDropdown({
                            key: row.key,
                            title: row.label,
                            x: rect.x,
                            y: rect.y,
                            width: rect.width,
                            height: rect.height,
                            selectedValue: row.selectedValue ?? '',
                            options: row.options,
                            onSelect: row.onSelect,
                          });
                        }}
                      />
                    ) : (
                      <Pressable
                        onPress={row.onPress}
                        style={({ hovered }: { hovered?: boolean }) => [
                          styles.desktopOutlineBtn,
                          hovered && { borderColor: Palette.white },
                        ]}
                      >
                        <Text style={styles.desktopOutlineBtnText}>{row.buttonLabel}</Text>
                        {row.externalIcon && (
                          <Ionicons name="open-outline" size={14} color={Palette.white} />
                        )}
                      </Pressable>
                    )}
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>

        {dropdownOverlay}
        {customServerModal}
      </View>
    );
  }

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
                  ? 'Synced · Tap to sync now'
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
          value: `Streaming: ${QUALITY_LABELS[settings.audioQuality]}`,
          onPress: () =>
            openMobileSelectModal(
              'mobile-audio-quality',
              'Streaming Audio Quality',
              settings.audioQuality,
              QUALITY_OPTIONS,
              (val) => void updateSettings({ audioQuality: val as AudioQuality })
            ),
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
          value: QUALITY_LABELS[settings.downloadQuality],
          onPress: () =>
            openMobileSelectModal(
              'mobile-dl-quality',
              'Download Quality',
              settings.downloadQuality,
              QUALITY_OPTIONS,
              (val) => void updateSettings({ downloadQuality: val as AudioQuality })
            ),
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
            openMobileSelectModal(
              'mobile-dl-location',
              'Download Location',
              settings.downloadLocation,
              DOWNLOAD_LOCATION_OPTIONS,
              (val) =>
                void updateSettings({
                  downloadLocation: val as 'documents' | 'cache',
                })
            ),
        },
        {
          icon: 'speedometer-outline',
          label: 'Max Download Storage Limit',
          value: storageLimitLabel,
          onPress: () =>
            openMobileSelectModal(
              'mobile-storage-limit',
              'Download Storage Limit',
              String(settings.maxDownloadStorageMb),
              STORAGE_LIMIT_OPTIONS,
              (val) => void updateSettings({ maxDownloadStorageMb: Number(val) })
            ),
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
          onPress: () =>
            openMobileSelectModal(
              'mobile-theme',
              'Choose Theme',
              settings.themeMode,
              THEME_OPTIONS,
              (val) => void updateSettings({ themeMode: val as ThemeMode })
            ),
        },
      ],
    },
    {
      title: 'Server & Library',
      items: [
        {
          icon: 'server-outline',
          iconColor: settings.customApiUrl || managedApiUrl ? Palette.brandGreen : undefined,
          label: 'Custom Audio Server',
          value: settings.customApiUrl
            ? `${settings.customApiUrl} · ${settings.customApiDownloadable ? 'Downloads on' : 'Stream only'}`
            : managedApiUrl
              ? 'Musify server (tap to use your own)'
              : 'Not configured (tap to set REST API URL)',
          onPress: openCustomServerModal,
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

      <ScrollView
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
      >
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

      {dropdownOverlay}
      {customServerModal}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  /* Minimal Spotify Desktop Settings Styles */
  desktopScroll: {
    paddingVertical: 32,
    paddingHorizontal: 32,
  },
  desktopContainer: {
    width: '100%',
    maxWidth: 780,
    alignSelf: 'center',
  },
  desktopTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 28,
  },
  desktopTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 32,
    color: Palette.white,
    letterSpacing: -0.8,
  },
  desktopSearchBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopSearchBox: {
    width: 240,
    height: 36,
    borderRadius: 4,
    backgroundColor: '#282828',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 8,
  },
  desktopSearchInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: Palette.white,
    paddingVertical: 0,
  },
  desktopSection: {
    marginBottom: 26,
    gap: 14,
  },
  desktopSectionHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: Palette.white,
    marginBottom: 2,
  },
  desktopSettingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 24,
    minHeight: 34,
  },
  desktopSettingLeft: {
    flex: 1,
    gap: 4,
  },
  desktopSettingLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: '#B3B3B3',
    lineHeight: 20,
  },
  desktopSettingHelper: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: '#8E8E8E',
    lineHeight: 18,
  },
  pillSwitchTrack: {
    width: 40,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    flexShrink: 0,
  },
  pillSwitchThumb: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Palette.white,
  },
  desktopSelectBox: {
    minWidth: 168,
    height: 34,
    borderRadius: 4,
    backgroundColor: '#333333',
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  desktopSelectBoxOpen: {
    backgroundColor: '#3E3E3E',
    borderColor: 'rgba(255,255,255,0.45)',
  },
  desktopSelectText: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: '#E5E5E5',
  },
  desktopOutlineBtn: {
    height: 32,
    paddingHorizontal: 16,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: '#727272',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  desktopOutlineBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Palette.white,
  },

  /* Dropdown Menu Portal Styles */
  dropdownPortalRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dropdownBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  desktopDropdownMenu: {
    position: 'absolute',
    backgroundColor: '#282828',
    borderRadius: 4,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 18,
  },
  desktopDropdownOption: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  desktopDropdownOptionHover: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  desktopDropdownOptionText: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: '#EAEAEA',
  },
  desktopDropdownOptionTextActive: {
    fontFamily: FontFamily.semiBold,
    color: Palette.brandGreen,
  },
  mobilePickerCard: {
    width: '86%',
    maxWidth: 360,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 16,
  },
  mobilePickerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    paddingHorizontal: 10,
    marginBottom: 8,
  },
  mobilePickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  mobilePickerOptionText: {
    fontSize: 14.5,
  },

  /* Mobile Settings Styles */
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
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 10,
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
    borderRadius: 6,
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
