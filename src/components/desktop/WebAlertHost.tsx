import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AlertButton,
} from 'react-native';

import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';

interface QueuedWebAlert {
  title: string;
  message?: string;
  buttons: AlertButton[];
}

/**
 * Replaces react-native-web's no-op `Alert.alert()` with a styled dark modal dialog
 * so update checks, backups, profile prompts, and confirmations work on Web & Desktop.
 */
export function WebAlertHost() {
  const [queue, setQueue] = useState<QueuedWebAlert[]>([]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const originalAlert = Alert.alert;

    Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
      const normalizedButtons =
        buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }];
      setQueue((prev) => [...prev, { title, message, buttons: normalizedButtons }]);
    };

    return () => {
      Alert.alert = originalAlert;
    };
  }, []);

  if (Platform.OS !== 'web' || queue.length === 0) return null;

  const current = queue[0];
  const dismissCurrent = () => {
    setQueue((prev) => prev.slice(1));
  };

  const cancelBtn = current.buttons.find((b) => b.style === 'cancel');

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        dismissCurrent();
        cancelBtn?.onPress?.();
      }}
    >
      <Pressable
        style={styles.backdrop}
        onPress={() => {
          dismissCurrent();
          cancelBtn?.onPress?.();
        }}
      >
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title}>{current.title}</Text>
          {current.message ? (
            <Text style={styles.message}>{current.message}</Text>
          ) : null}

          <View style={styles.buttonsRow}>
            {current.buttons.map((btn, index) => {
              const isDestructive = btn.style === 'destructive';
              const isCancel = btn.style === 'cancel';
              const isPrimary =
                !isCancel &&
                !isDestructive &&
                index === current.buttons.length - 1;

              return (
                <Pressable
                  key={`${btn.text || 'OK'}-${index}`}
                  onPress={() => {
                    dismissCurrent();
                    btn.onPress?.();
                  }}
                  style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                    styles.btn,
                    isPrimary && styles.btnPrimary,
                    isDestructive && styles.btnDestructive,
                    isCancel && styles.btnCancel,
                    hovered && { opacity: 0.9 },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text
                    style={[
                      styles.btnText,
                      isPrimary && styles.btnTextPrimary,
                      isDestructive && styles.btnTextDestructive,
                    ]}
                  >
                    {btn.text || 'OK'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#181820',
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    padding: 22,
    gap: 10,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: Palette.white,
  },
  message: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: '#B8B8C6',
    lineHeight: 20,
  },
  buttonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 10,
  },
  btn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  btnCancel: {
    backgroundColor: 'transparent',
  },
  btnPrimary: {
    backgroundColor: Palette.brandGreen,
    borderColor: Palette.brandGreen,
  },
  btnDestructive: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  btnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Palette.white,
  },
  btnTextPrimary: {
    color: '#08080C',
  },
  btnTextDestructive: {
    color: '#F87171',
  },
});
