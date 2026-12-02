import React, { useEffect } from 'react';

import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';
import { normalizeHex, selectDominantColorFromRgbSamples } from '@/utils/colorUtils';
import { sanitizeMediaUri, setBoundedCache } from '@/utils/security';

const extractedColorCache = new Map<string, string>();

interface ArtworkColorSamplerProps {
  track: Track | null;
}

/**
 * Web/Desktop canvas color sampler for track dominant color gradients.
 * Falls back silently if image origin blocks canvas pixel extraction.
 */
export const ArtworkColorSampler = React.memo(function ArtworkColorSampler({
  track,
}: ArtworkColorSamplerProps) {
  const rawArtworkUri = track?.localArtworkUri || track?.artworkUrl;
  const artworkUri = sanitizeMediaUri(rawArtworkUri, { allowLocal: true });
  const trackId = track?.id;
  const currentColor = track?.dominantColor;
  const dataSaver = useSettingsStore((s) => s.settings.dataSaver);
  const offlineOnly = useSettingsStore((s) => s.settings.offlineOnly);
  const updateLibraryColor = useLibraryStore((s) => s.updateTrackColor);
  const updatePlayerColor = usePlayerStore((s) => s.updateTrackColor);

  const skipRemote = Boolean(
    (dataSaver || offlineOnly) &&
      artworkUri &&
      !track?.localArtworkUri &&
      /^https?:\/\//i.test(artworkUri)
  );

  useEffect(() => {
    if (!trackId || !artworkUri || skipRemote || typeof document === 'undefined') return;

    const cached = extractedColorCache.get(artworkUri);
    if (cached) {
      if (normalizeHex(currentColor) !== cached) {
        updatePlayerColor(trackId, cached);
        void updateLibraryColor(trackId, cached).catch(() => {});
      }
      return;
    }

    let cancelled = false;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 36;
        canvas.height = 36;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 36, 36);
        const data = ctx.getImageData(0, 0, 36, 36).data;
        const samples: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          samples.push(data[i], data[i + 1], data[i + 2]);
        }
        const dominant = selectDominantColorFromRgbSamples(samples);
        if (!dominant) return;
        const normalized = normalizeHex(dominant) ?? dominant;
        setBoundedCache(extractedColorCache, artworkUri, normalized, 250);
        updatePlayerColor(trackId, normalized);
        void updateLibraryColor(trackId, normalized).catch(() => {});
      } catch {
        // Cross-origin canvas tainting is expected for third-party covers
      }
    };
    img.src = artworkUri;

    return () => {
      cancelled = true;
    };
  }, [trackId, artworkUri, currentColor, skipRemote, updateLibraryColor, updatePlayerColor]);

  return null;
});
