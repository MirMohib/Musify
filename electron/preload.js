const { contextBridge, ipcRenderer } = require('electron');

const pkg = require('./package.json');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,
  appVersion: pkg.version || '1.0.0',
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
  updates: {
    getMetadataSync: () => ipcRenderer.sendSync('ota:getMetadataSync'),
    check: () => ipcRenderer.invoke('ota:check'),
    downloadAndApply: (reloadImmediately = true) =>
      ipcRenderer.invoke('ota:downloadAndApply', reloadImmediately),
  },
});
