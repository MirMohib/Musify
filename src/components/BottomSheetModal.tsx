import React, { useContext } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useAppTheme } from '@/store/useSettingsStore';

interface BottomSheetModalProps {
  visible: boolean;
  onClose: () => void;
  maxHeight?: DimensionValue;
  backgroundColor?: string;
  children: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}

/**
 * Reusable dimmed-backdrop bottom sheet on Mobile and centered compact dialog on Desktop
 * matching Spotify Connect / Saved in / Sleep timer modal surfaces.
 */
export function BottomSheetModal({
  visible,
  onClose,
  maxHeight = '76%',
  backgroundColor,
  children,
  contentStyle,
}: BottomSheetModalProps) {
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();
  const sheetBg =
    backgroundColor ?? (isDesktop ? '#282828' : theme.isDark ? '#212121' : theme.surface);

  return (
    <Modal
      visible={visible}
      transparent
      animationType={isDesktop ? 'fade' : 'slide'}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, isDesktop && styles.backdropDesktop]}>
        <Pressable
          style={isDesktop ? StyleSheet.absoluteFill : styles.dismissArea}
          onPress={onClose}
          accessibilityLabel="Close dialog"
        />
        <View
          style={[
            isDesktop ? styles.dialogDesktop : styles.sheet,
            {
              backgroundColor: sheetBg,
              maxHeight: isDesktop ? 540 : maxHeight,
              paddingBottom: isDesktop ? 16 : Math.max(insets.bottom, 16),
            },
            contentStyle,
          ]}
        >
          {!isDesktop && (
            <View
              style={[
                styles.handle,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255,255,255,0.32)'
                    : 'rgba(0,0,0,0.22)',
                },
              ]}
            />
          )}
          {children}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'flex-end',
  },
  backdropDesktop: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
    overflow: 'hidden',
  },
  dialogDesktop: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 12,
    paddingTop: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.55,
    shadowRadius: 28,
    elevation: 18,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
});
