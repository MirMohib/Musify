import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MusifyLogo } from '@/components/MusifyLogo';
import { logError } from '@/services/analytics/eventLogger';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Global crash-resilience boundary so unexpected render exceptions display a clean
 * dark recovery card instead of leaving the user on an unresponsive screen.
 */
export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'An unexpected display error occurred.',
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    logError(error, 'render', info?.componentStack ?? undefined);
  }

  handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View style={styles.root}>
        <View style={styles.card}>
          <MusifyLogo size={48} />
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.subtitle} numberOfLines={3}>
            {this.state.errorMessage || 'Musify ran into an unexpected screen error.'}
          </Text>
          <Pressable
            onPress={this.handleRecover}
            style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel="Recover Musify interface"
          >
            <Ionicons name="refresh" size={17} color="#09090D" />
            <Text style={styles.btnText}>Reload Interface</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0A0A0E',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#16161E',
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: 26,
    alignItems: 'center',
    gap: 12,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: Palette.white,
    marginTop: 4,
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#A8A8B6',
    textAlign: 'center',
  },
  btn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Palette.brandGreen,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: Radii.pill,
  },
  btnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#09090D',
  },
});
