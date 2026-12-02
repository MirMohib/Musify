import { Platform, useWindowDimensions } from 'react-native';

export const DESKTOP_BREAKPOINT = 860;
export const WIDE_DESKTOP_BREAKPOINT = 1220;

export function useIsDesktop(): {
  isDesktop: boolean;
  isWideDesktop: boolean;
  width: number;
} {
  const { width } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  return {
    isDesktop: isWeb && width >= DESKTOP_BREAKPOINT,
    isWideDesktop: isWeb && width >= WIDE_DESKTOP_BREAKPOINT,
    width,
  };
}
