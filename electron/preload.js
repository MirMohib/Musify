const { contextBridge, ipcRenderer } = require('electron');

function safeGetMetadata() {
  try {
    return ipcRenderer.sendSync('ota:getMetadataSync');
  } catch {
    return null;
  }
}

const initialMeta = safeGetMetadata();

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,
  appVersion: (initialMeta && initialMeta.appVersion) || '1.0.0',
  storage: {
    load: () => ipcRenderer.invoke('db:load'),
    save: (serialized) => ipcRenderer.invoke('db:save', serialized),
  },
  files: {
    pickAudioFiles: () => ipcRenderer.invoke('files:pickAudio'),
    scanMusicFolder: () => ipcRenderer.invoke('files:scanFolder'),
    pickJsonBackup: () => ipcRenderer.invoke('files:pickJsonBackup'),
    saveJsonBackup: (filename, content) =>
      ipcRenderer.invoke('files:saveJsonBackup', filename, content),
    pickAvatarImage: () => ipcRenderer.invoke('files:pickAvatarImage'),
  },
  downloads: {
    downloadTrackFile: (url, filename, trackId) =>
      ipcRenderer.invoke('downloads:track', url, filename, trackId),
    removeTrackFile: (localUri) => ipcRenderer.invoke('downloads:remove', localUri),
    getDownloadsTotalBytes: () => ipcRenderer.invoke('downloads:totalBytes'),
  },
  windowControls: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggleMaximize'),
    close: () => ipcRenderer.send('window:close'),
  },
  media: {
    updateState: (state) => ipcRenderer.send('media:updateState', state),
    onCommand: (callback) => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, command) => {
        callback(command);
      };
      ipcRenderer.on('media:command', handler);
      return () => {
        ipcRenderer.removeListener('media:command', handler);
      };
    },
  },
  updates: {
    getMetadataSync: () => safeGetMetadata(),
    check: () => ipcRenderer.invoke('ota:check'),
    downloadAndApply: (reloadImmediately = true) =>
      ipcRenderer.invoke('ota:downloadAndApply', reloadImmediately),
  },
});
