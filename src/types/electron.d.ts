export interface ElectronPickedAudioFile {
  name: string;
  fileUrl: string;
  sizeBytes?: number;
}

export interface ElectronDownloadResult {
  localUri: string;
  bytesWritten: number;
  totalBytes: number;
}

export type ElectronMediaCommand = 'previous' | 'togglePlayPause' | 'next';

export interface ElectronTaskbarMediaState {
  hasTrack: boolean;
  isPlaying: boolean;
  canPrev: boolean;
  canNext: boolean;
  title?: string;
  artist?: string;
}

export interface ElectronWindowBridge {
  isElectron: boolean;
  platform: string;
  appVersion: string;
  storage?: {
    load: () => Promise<string | null>;
    save: (serialized: string) => Promise<void>;
  };
  files?: {
    pickAudioFiles: () => Promise<{ canceled: boolean; files: ElectronPickedAudioFile[] }>;
    scanMusicFolder: () => Promise<{ canceled: boolean; folderPath?: string; files: ElectronPickedAudioFile[] }>;
    pickJsonBackup: () => Promise<{ canceled: boolean; content?: string }>;
    saveJsonBackup: (filename: string, content: string) => Promise<{ canceled: boolean; filePath?: string }>;
    pickAvatarImage: () => Promise<{ canceled: boolean; dataUrl?: string }>;
  };
  downloads?: {
    downloadTrackFile: (
      url: string,
      filename: string,
      trackId: string
    ) => Promise<ElectronDownloadResult>;
    removeTrackFile: (localUri: string) => Promise<void>;
    getDownloadsTotalBytes: () => Promise<number>;
  };
  windowControls?: {
    minimize: () => void;
    toggleMaximize: () => void;
    close: () => void;
  };
  media?: {
    updateState: (state: ElectronTaskbarMediaState) => void;
    onCommand: (callback: (command: ElectronMediaCommand) => void) => () => void;
  };
  updates?: {
    getMetadataSync: () => {
      appVersion: string;
      enabled: boolean;
      channel: string | null;
      runtimeVersion: string;
      updateId: string | null;
      shortUpdateId: string | null;
      createdAt: string | null;
      isEmbeddedLaunch: boolean;
    };
    check: () => Promise<{
      status: 'available' | 'up-to-date' | 'disabled' | 'error';
      isUpdateAvailable: boolean;
      isRollback: boolean;
      updateId: string | null;
      createdAt: string | null;
      message: string;
    }>;
    downloadAndApply: (reloadImmediately?: boolean) => Promise<{
      status: 'ready' | 'up-to-date' | 'disabled' | 'error';
      applied: boolean;
      updateId: string | null;
      message: string;
    }>;
  };
}

declare global {
  interface Window {
    electronAPI?: ElectronWindowBridge;
  }
}

export {};
