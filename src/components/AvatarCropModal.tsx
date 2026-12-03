import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image as RNImage,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import type { AvatarCropConfig } from '@/types/music';

const CROP_VIEWPORT_SIZE = 256;
const EXPORT_CANVAS_SIZE = 512;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

export interface AvatarCropResult {
  uri: string;
  crop?: AvatarCropConfig;
}

interface AvatarCropModalProps {
  visible: boolean;
  imageUri: string | null;
  initialCrop?: AvatarCropConfig;
  onCancel: () => void;
  onChooseDifferent?: () => void;
  onApply: (result: AvatarCropResult) => void | Promise<void>;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function computeBaseDimensions(aspect: number): { baseW: number; baseH: number } {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  if (safeAspect >= 1) {
    return {
      baseW: CROP_VIEWPORT_SIZE * safeAspect,
      baseH: CROP_VIEWPORT_SIZE,
    };
  }
  return {
    baseW: CROP_VIEWPORT_SIZE,
    baseH: CROP_VIEWPORT_SIZE / safeAspect,
  };
}

function clampPanOffsets(
  panX: number,
  panY: number,
  zoom: number,
  aspect: number
): { x: number; y: number } {
  const { baseW, baseH } = computeBaseDimensions(aspect);
  const maxX = Math.max(0, (baseW * zoom - CROP_VIEWPORT_SIZE) / 2);
  const maxY = Math.max(0, (baseH * zoom - CROP_VIEWPORT_SIZE) / 2);
  return {
    x: clamp(panX, -maxX, maxX),
    y: clamp(panY, -maxY, maxY),
  };
}

async function renderCroppedWebDataUrl(
  imageUri: string,
  zoom: number,
  panX: number,
  panY: number,
  aspect: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      reject(new Error('Canvas unavailable'));
      return;
    }

    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const naturalAspect =
          img.naturalWidth > 0 && img.naturalHeight > 0
            ? img.naturalWidth / img.naturalHeight
            : aspect;
        const { baseW, baseH } = computeBaseDimensions(naturalAspect);
        const outRatio = EXPORT_CANVAS_SIZE / CROP_VIEWPORT_SIZE;
        const drawW = baseW * zoom * outRatio;
        const drawH = baseH * zoom * outRatio;
        const drawX = (EXPORT_CANVAS_SIZE - drawW) / 2 + panX * outRatio;
        const drawY = (EXPORT_CANVAS_SIZE - drawH) / 2 + panY * outRatio;

        const canvas = document.createElement('canvas');
        canvas.width = EXPORT_CANVAS_SIZE;
        canvas.height = EXPORT_CANVAS_SIZE;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('2D canvas context unavailable'));
          return;
        }

        ctx.fillStyle = '#121212';
        ctx.fillRect(0, 0, EXPORT_CANVAS_SIZE, EXPORT_CANVAS_SIZE);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, drawX, drawY, drawW, drawH);

        resolve(canvas.toDataURL('image/jpeg', 0.92));
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to crop image'));
      }
    };
    img.onerror = () => reject(new Error('Failed to load selected image'));
    img.src = imageUri;
  });
}

interface CropEditorBodyProps {
  imageUri: string;
  initialCrop?: AvatarCropConfig;
  onCancel: () => void;
  onChooseDifferent?: () => void;
  onApply: (result: AvatarCropResult) => void | Promise<void>;
}

function CropEditorBody({
  imageUri,
  initialCrop,
  onCancel,
  onChooseDifferent,
  onApply,
}: CropEditorBodyProps) {
  const [aspect, setAspect] = useState<number>(initialCrop?.aspect ?? 1);
  const [zoom, setZoom] = useState<number>(
    clamp(initialCrop?.zoom ?? 1, MIN_ZOOM, MAX_ZOOM)
  );
  const [pan, setPan] = useState<{ x: number; y: number }>(() => ({
    x: (initialCrop?.offsetXRatio ?? 0) * CROP_VIEWPORT_SIZE,
    y: (initialCrop?.offsetYRatio ?? 0) * CROP_VIEWPORT_SIZE,
  }));
  const [saving, setSaving] = useState(false);
  const [sliderWidth, setSliderWidth] = useState(200);

  const dragStartRef = useRef<{
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
    pointerId: number | null;
  }>({
    startX: 0,
    startY: 0,
    originPanX: 0,
    originPanY: 0,
    pointerId: null,
  });
  const sliderPointerIdRef = useRef<number | null>(null);

  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    let active = true;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const probe = new window.Image();
      probe.onload = () => {
        if (!active) return;
        if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
          const nextAspect = probe.naturalWidth / probe.naturalHeight;
          setAspect(nextAspect);
          setPan((prev) =>
            clampPanOffsets(prev.x, prev.y, zoomRef.current, nextAspect)
          );
        }
      };
      probe.src = imageUri;
    } else {
      RNImage.getSize(
        imageUri,
        (w, h) => {
          if (!active || w <= 0 || h <= 0) return;
          const nextAspect = w / h;
          setAspect(nextAspect);
          setPan((prev) =>
            clampPanOffsets(prev.x, prev.y, zoomRef.current, nextAspect)
          );
        },
        () => {}
      );
    }
    return () => {
      active = false;
    };
  }, [imageUri]);

  const applyZoom = (nextZoomRaw: number) => {
    const nextZoom = clamp(nextZoomRaw, MIN_ZOOM, MAX_ZOOM);
    setZoom(nextZoom);
    setPan((prev) => clampPanOffsets(prev.x, prev.y, nextZoom, aspect));
  };

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const nativeViewportResponderProps =
    Platform.OS === 'web'
      ? {}
      : {
          onStartShouldSetResponder: () => true,
          onMoveShouldSetResponder: () => true,
          onResponderGrant: (e: { nativeEvent: { pageX: number; pageY: number } }) => {
            dragStartRef.current = {
              pointerId: 1,
              startX: e.nativeEvent.pageX,
              startY: e.nativeEvent.pageY,
              originPanX: pan.x,
              originPanY: pan.y,
            };
          },
          onResponderMove: (e: { nativeEvent: { pageX: number; pageY: number } }) => {
            const dx = e.nativeEvent.pageX - dragStartRef.current.startX;
            const dy = e.nativeEvent.pageY - dragStartRef.current.startY;
            setPan(
              clampPanOffsets(
                dragStartRef.current.originPanX + dx,
                dragStartRef.current.originPanY + dy,
                zoom,
                aspect
              )
            );
          },
        };

  const webViewportProps =
    Platform.OS === 'web'
      ? ({
          onPointerDown: (e: {
            pointerId: number;
            clientX: number;
            clientY: number;
            currentTarget: { setPointerCapture?: (id: number) => void };
            preventDefault: () => void;
          }) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            dragStartRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              originPanX: pan.x,
              originPanY: pan.y,
            };
          },
          onPointerMove: (e: {
            pointerId: number;
            clientX: number;
            clientY: number;
          }) => {
            if (dragStartRef.current.pointerId !== e.pointerId) return;
            const dx = e.clientX - dragStartRef.current.startX;
            const dy = e.clientY - dragStartRef.current.startY;
            setPan(
              clampPanOffsets(
                dragStartRef.current.originPanX + dx,
                dragStartRef.current.originPanY + dy,
                zoom,
                aspect
              )
            );
          },
          onPointerUp: (e: {
            pointerId: number;
            currentTarget: { releasePointerCapture?: (id: number) => void };
          }) => {
            if (dragStartRef.current.pointerId !== e.pointerId) return;
            dragStartRef.current.pointerId = null;
            e.currentTarget.releasePointerCapture?.(e.pointerId);
          },
          onPointerCancel: () => {
            dragStartRef.current.pointerId = null;
          },
          onWheel: (e: { deltaY: number; preventDefault: () => void }) => {
            e.preventDefault();
            const step = e.deltaY < 0 ? 0.1 : -0.1;
            applyZoom(zoom + step);
          },
        } as Record<string, unknown>)
      : {};

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      if (Platform.OS === 'web') {
        try {
          const croppedDataUrl = await renderCroppedWebDataUrl(
            imageUri,
            zoom,
            pan.x,
            pan.y,
            aspect
          );
          await onApply({ uri: croppedDataUrl, crop: undefined });
          return;
        } catch {
          // Fallback to non-destructive crop metadata if CORS blocks canvas export
        }
      }

      await onApply({
        uri: imageUri,
        crop: {
          zoom,
          offsetXRatio: pan.x / CROP_VIEWPORT_SIZE,
          offsetYRatio: pan.y / CROP_VIEWPORT_SIZE,
          aspect,
        },
      });
    } finally {
      setSaving(false);
    }
  };

  const { baseW, baseH } = computeBaseDimensions(aspect);
  const zoomRatio = (zoom - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM);
  const thumbLeft = clamp(zoomRatio * sliderWidth - 7, 0, Math.max(0, sliderWidth - 14));

  const updateZoomFromClientX = (clientX: number, rectLeft: number, rectWidth: number) => {
    const ratio = clamp((clientX - rectLeft) / Math.max(1, rectWidth), 0, 1);
    applyZoom(MIN_ZOOM + ratio * (MAX_ZOOM - MIN_ZOOM));
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Adjust profile photo</Text>
        <Pressable onPress={onCancel} hitSlop={8} accessibilityLabel="Close cropper">
          <Ionicons name="close" size={22} color="#B3B3B3" />
        </Pressable>
      </View>

      <Text style={styles.subtitle}>
        Drag the photo to reposition and use the slider to zoom in or out.
      </Text>

      {/* Circular Crop Stage */}
      <View style={styles.stageOuter}>
        <View
          style={[
            styles.circleViewport,
            Platform.OS === 'web' &&
              ({ cursor: 'grab', touchAction: 'none', userSelect: 'none' } as never),
          ]}
          {...nativeViewportResponderProps}
          {...webViewportProps}
        >
          <Image
            source={{ uri: imageUri }}
            contentFit="cover"
            style={[
              styles.cropImage,
              {
                width: baseW,
                height: baseH,
                left: (CROP_VIEWPORT_SIZE - baseW) / 2,
                top: (CROP_VIEWPORT_SIZE - baseH) / 2,
                transform: [
                  { translateX: pan.x },
                  { translateY: pan.y },
                  { scale: zoom },
                ],
              },
            ]}
          />

          {/* Subtle Circular Guide Ring */}
          <View pointerEvents="none" style={styles.circleGuideRing} />
        </View>
      </View>

      {/* Zoom Controls */}
      <View style={styles.zoomRow}>
        <Pressable
          onPress={() => applyZoom(zoom - 0.15)}
          hitSlop={8}
          style={styles.zoomStepBtn}
          accessibilityLabel="Zoom out"
        >
          <Ionicons name="remove" size={18} color="#B3B3B3" />
        </Pressable>

        <View
          onLayout={(e: LayoutChangeEvent) => setSliderWidth(e.nativeEvent.layout.width)}
          style={[
            styles.sliderWrap,
            Platform.OS === 'web' &&
              ({ cursor: 'pointer', touchAction: 'none', userSelect: 'none' } as never),
          ]}
          {...(Platform.OS === 'web'
            ? ({
                onPointerDown: (e: {
                  pointerId: number;
                  clientX: number;
                  currentTarget: {
                    getBoundingClientRect: () => { left: number; width: number };
                    setPointerCapture?: (id: number) => void;
                  };
                  preventDefault: () => void;
                }) => {
                  e.preventDefault();
                  sliderPointerIdRef.current = e.pointerId;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  const rect = e.currentTarget.getBoundingClientRect();
                  updateZoomFromClientX(e.clientX, rect.left, rect.width || sliderWidth);
                },
                onPointerMove: (e: {
                  pointerId: number;
                  clientX: number;
                  currentTarget: {
                    getBoundingClientRect: () => { left: number; width: number };
                  };
                }) => {
                  if (sliderPointerIdRef.current !== e.pointerId) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  updateZoomFromClientX(e.clientX, rect.left, rect.width || sliderWidth);
                },
                onPointerUp: (e: {
                  pointerId: number;
                  currentTarget: { releasePointerCapture?: (id: number) => void };
                }) => {
                  if (sliderPointerIdRef.current !== e.pointerId) return;
                  sliderPointerIdRef.current = null;
                  e.currentTarget.releasePointerCapture?.(e.pointerId);
                },
              } as Record<string, unknown>)
            : {
                onStartShouldSetResponder: () => true,
                onResponderGrant: (e: { nativeEvent: { locationX: number } }) => {
                  const ratio = clamp(
                    e.nativeEvent.locationX / Math.max(1, sliderWidth),
                    0,
                    1
                  );
                  applyZoom(MIN_ZOOM + ratio * (MAX_ZOOM - MIN_ZOOM));
                },
                onResponderMove: (e: { nativeEvent: { locationX: number } }) => {
                  const ratio = clamp(
                    e.nativeEvent.locationX / Math.max(1, sliderWidth),
                    0,
                    1
                  );
                  applyZoom(MIN_ZOOM + ratio * (MAX_ZOOM - MIN_ZOOM));
                },
              })}
        >
          <View pointerEvents="none" style={styles.sliderTrackBg}>
            <View
              pointerEvents="none"
              style={[
                styles.sliderTrackFill,
                { width: `${Math.round(zoomRatio * 100)}%` },
              ]}
            />
          </View>
          <View pointerEvents="none" style={[styles.sliderThumb, { left: thumbLeft }]} />
        </View>

        <Pressable
          onPress={() => applyZoom(zoom + 0.15)}
          hitSlop={8}
          style={styles.zoomStepBtn}
          accessibilityLabel="Zoom in"
        >
          <Ionicons name="add" size={18} color="#B3B3B3" />
        </Pressable>

        <Text style={styles.zoomPctText}>{Math.round(zoom * 100)}%</Text>
      </View>

      {/* Footer Buttons */}
      <View style={styles.footerRow}>
        <View style={styles.footerLeft}>
          <Pressable onPress={handleReset} style={styles.textLinkBtn}>
            <Text style={styles.textLinkLabel}>Reset</Text>
          </Pressable>
          {onChooseDifferent && (
            <Pressable onPress={onChooseDifferent} style={styles.textLinkBtn}>
              <Text style={styles.textLinkLabel}>Change file</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.footerRight}>
          <Pressable onPress={onCancel} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>

          <Pressable
            onPress={() => void handleSave()}
            disabled={saving}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.applyBtn,
              hovered && { backgroundColor: '#3BE477' },
              pressed && { opacity: 0.88 },
            ]}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#000000" />
            ) : (
              <Text style={styles.applyText}>Apply</Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export function AvatarCropModal({
  visible,
  imageUri,
  initialCrop,
  onCancel,
  onChooseDifferent,
  onApply,
}: AvatarCropModalProps) {
  return (
    <Modal
      visible={visible && Boolean(imageUri)}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        {imageUri ? (
          <CropEditorBody
            key={imageUri}
            imageUri={imageUri}
            initialCrop={initialCrop}
            onCancel={onCancel}
            onChooseDifferent={onChooseDifferent}
            onApply={onApply}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#282828',
    borderRadius: 10,
    padding: 22,
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
    color: Palette.white,
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: '#B3B3B3',
    lineHeight: 18,
    marginTop: -6,
  },
  stageOuter: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    backgroundColor: '#181818',
    borderRadius: 8,
  },
  circleViewport: {
    width: CROP_VIEWPORT_SIZE,
    height: CROP_VIEWPORT_SIZE,
    borderRadius: CROP_VIEWPORT_SIZE / 2,
    overflow: 'hidden',
    backgroundColor: '#121212',
    position: 'relative',
  },
  cropImage: {
    position: 'absolute',
  },
  circleGuideRing: {
    ...StyleSheet.absoluteFill,
    borderRadius: CROP_VIEWPORT_SIZE / 2,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  zoomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
  },
  zoomStepBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#383838',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderWrap: {
    flex: 1,
    height: 24,
    justifyContent: 'center',
    position: 'relative',
  },
  sliderTrackBg: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#4D4D4D',
    overflow: 'hidden',
  },
  sliderTrackFill: {
    height: '100%',
    backgroundColor: Palette.brandGreen,
    borderRadius: 2,
  },
  sliderThumb: {
    position: 'absolute',
    top: 5,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: Palette.white,
  },
  zoomPctText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#B3B3B3',
    minWidth: 38,
    textAlign: 'right',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  textLinkBtn: {
    paddingVertical: 6,
  },
  textLinkLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: '#B3B3B3',
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  cancelText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: '#B3B3B3',
  },
  applyBtn: {
    minWidth: 84,
    height: 36,
    paddingHorizontal: 20,
    borderRadius: Radii.pill,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#000000',
  },
});
