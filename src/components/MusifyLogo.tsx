import { Image } from 'expo-image';
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

const MUSIFY_BRAND_ICON = require('../../assets/images/splash-icon.png');

interface MusifyLogoProps {
  size?: number;
  circleColor?: string;
  waveColor?: string;
}

/**
 * Renders the official Musify S-wave brand mark.
 * Uses the crisp official icon asset by default, and renders matching S-wave SVG
 * vectors when custom tint colors are requested (e.g. monochrome code badges).
 */
export function MusifyLogo({
  size = 53,
  circleColor,
  waveColor,
}: MusifyLogoProps) {
  if (!circleColor && !waveColor) {
    return (
      <Image
        source={MUSIFY_BRAND_ICON}
        style={{ width: size, height: size }}
        contentFit="contain"
      />
    );
  }

  const resolvedCircle = circleColor ?? '#B0F915';
  const resolvedWave = waveColor ?? '#121212';

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      <Circle cx="50" cy="50" r="48" fill={resolvedCircle} />
      <Path
        d="M30 24C40 22 46 26 53 32C59 38 65 39 73 37"
        stroke={resolvedWave}
        strokeWidth="9.5"
        strokeLinecap="round"
      />
      <Path
        d="M17 50C26 40 39 40 52 49C64 58 75 58 84 49"
        stroke={resolvedWave}
        strokeWidth="10"
        strokeLinecap="round"
      />
      <Path
        d="M28 65C38 63 45 67 52 73C58 79 64 80 71 78"
        stroke={resolvedWave}
        strokeWidth="9.5"
        strokeLinecap="round"
      />
    </Svg>
  );
}
