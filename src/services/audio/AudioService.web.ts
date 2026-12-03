import type {
  AudioBackend,
  AudioPlaybackStatus,
  AudioStatusListener,
} from '@/services/audio/AudioService';
import type { Track } from '@/types/music';

/**
 * Web & Electron HTML5 audio backend with OS MediaSession integration
 * (Windows media overlay + macOS Control Center / TouchBar support).
 */
class WebAudioBackend implements AudioBackend {
  private audio: HTMLAudioElement | null = null;
  private listeners = new Set<AudioStatusListener>();
  private currentTrackId: string | null = null;
  private lastFinishTrackId: string | null = null;
  private desiredVolume = 1;
  private desiredRate = 1;
  private pendingSeekSec: number | null = null;
  private isLoadingSource = false;
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('play', () => {
          void this.play();
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          void this.pause();
        });
        navigator.mediaSession.setActionHandler('seekto', (details) => {
          if (typeof details.seekTime === 'number') {
            void this.seekTo(details.seekTime * 1000);
          }
        });
      } catch {
        // Ignore unsupported mediaSession actions
      }
    }
  }

  private emitStatus(overrides: Partial<AudioPlaybackStatus> = {}): void {
    const audio = this.audio;
    const durationSec = audio && Number.isFinite(audio.duration) ? audio.duration : 0;
    const currentSec = audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0;

    const mapped: AudioPlaybackStatus = {
      isLoaded: Boolean(audio && audio.readyState >= 1),
      isPlaying: Boolean(audio && !audio.paused && !audio.ended),
      isBuffering: Boolean(
        audio && (audio.seeking || (audio.readyState > 0 && audio.readyState < 3 && !audio.paused))
      ),
      positionMs: Math.max(0, Math.round(currentSec * 1000)),
      durationMs: Math.max(0, Math.round(durationSec * 1000)),
      didJustFinish: false,
      error: null,
      ...overrides,
    };

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = mapped.isPlaying ? 'playing' : 'paused';
        if (
          typeof navigator.mediaSession.setPositionState === 'function' &&
          durationSec > 0 &&
          Number.isFinite(durationSec)
        ) {
          navigator.mediaSession.setPositionState({
            duration: durationSec,
            playbackRate: this.desiredRate,
            position: Math.min(durationSec, Math.max(0, currentSec)),
          });
        }
      } catch {
        // Ignore transient position state errors
      }
    }

    for (const listener of this.listeners) {
      listener(mapped);
    }
  }

  private ensureAudioElement(): HTMLAudioElement {
    if (this.audio) return this.audio;
    if (typeof Audio === 'undefined') {
      throw new Error('HTML5 Audio is unavailable in this environment.');
    }

    const el = new Audio();
    el.preload = 'auto';
    el.volume = this.desiredVolume;
    el.playbackRate = this.desiredRate;

    const sync = () => this.emitStatus();
    el.addEventListener('timeupdate', sync);
    el.addEventListener('play', sync);
    el.addEventListener('pause', sync);
    el.addEventListener('playing', sync);
    el.addEventListener('waiting', sync);
    el.addEventListener('seeking', sync);
    el.addEventListener('seeked', sync);
    el.addEventListener('loadedmetadata', () => {
      if (this.pendingSeekSec !== null) {
        const target = this.pendingSeekSec;
        this.pendingSeekSec = null;
        try {
          el.currentTime = target;
        } catch {
          // Ignore seek errors on non-seekable streams
        }
      }
      sync();
    });
    el.addEventListener('durationchange', sync);
    el.addEventListener('ended', () => {
      const didJustFinish =
        this.currentTrackId !== null && this.lastFinishTrackId !== this.currentTrackId;
      if (didJustFinish) {
        this.lastFinishTrackId = this.currentTrackId;
      }
      this.emitStatus({ isPlaying: false, didJustFinish });
    });
    el.addEventListener('error', () => {
      if (!el.getAttribute('src') || this.isLoadingSource) {
        return;
      }
      this.emitStatus({
        isLoaded: false,
        isPlaying: false,
        error: 'Failed to load audio stream.',
      });
    });

    this.audio = el;
    return el;
  }

  async loadAndPlay(uri: string, track: Track): Promise<void> {
    await this.initialize();
    const el = this.ensureAudioElement();
    this.currentTrackId = track.id;
    this.lastFinishTrackId = null;
    this.pendingSeekSec = null;
    this.isLoadingSource = true;

    el.src = uri;
    el.load();
    el.volume = this.desiredVolume;
    el.playbackRate = this.desiredRate;

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      try {
        const art = track.localArtworkUri || track.artworkUrl;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title,
          artist: track.artist,
          album: track.album || '',
          artwork: art ? [{ src: art }] : [],
        });
      } catch {
        // Ignore metadata restrictions
      }
    }

    try {
      await el.play();
      this.emitStatus({ isLoaded: true, isPlaying: true, error: null });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      throw new Error('Failed to load audio stream.');
    } finally {
      this.isLoadingSource = false;
    }
  }

  async play(): Promise<void> {
    if (!this.audio) return;
    this.lastFinishTrackId = null;
    try {
      await this.audio.play();
      this.emitStatus({ error: null });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      throw err;
    }
  }

  async pause(): Promise<void> {
    if (!this.audio) return;
    this.audio.pause();
    this.emitStatus();
  }

  async seekTo(positionMs: number): Promise<void> {
    const targetSec = Math.max(0, positionMs / 1000);
    if (!this.audio) {
      this.pendingSeekSec = targetSec;
      return;
    }
    if (this.audio.readyState === 0) {
      this.pendingSeekSec = targetSec;
      this.emitStatus({ positionMs: Math.round(targetSec * 1000) });
      return;
    }
    this.pendingSeekSec = null;
    try {
      this.audio.currentTime = targetSec;
    } catch {
      // Ignore DOMException if media is temporarily not seekable
    }
    this.emitStatus({ positionMs: Math.round(targetSec * 1000) });
  }

  async setVolume(volume: number): Promise<void> {
    this.desiredVolume = Math.max(0, Math.min(1, volume));
    if (this.audio) {
      this.audio.volume = this.desiredVolume;
    }
  }

  async setPlaybackRate(rate: number): Promise<void> {
    this.desiredRate = rate;
    if (this.audio) {
      this.audio.playbackRate = rate;
    }
  }

  subscribe(listener: AudioStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async dispose(): Promise<void> {
    this.pendingSeekSec = null;
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      this.audio = null;
    }
  }
}

export const audioService: AudioBackend = new WebAudioBackend();
