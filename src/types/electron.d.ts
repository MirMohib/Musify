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
}

declare global {
  interface Window {
    electronAPI?: ElectronWindowBridge;
  }
}

export {};
