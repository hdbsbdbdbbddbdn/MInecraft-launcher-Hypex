const { contextBridge, ipcRenderer } = require('electron');

// Renderer bekommt nur die ausdrücklich freigegebenen Launcher-Funktionen.
contextBridge.exposeInMainWorld('hypex', {
  init: () => ipcRenderer.invoke('app:init'),
  getVersions: () => ipcRenderer.invoke('minecraft:versions'),
  login: () => ipcRenderer.invoke('account:login'),
  logout: () => ipcRenderer.invoke('account:logout'),
  createProfile: (data) => ipcRenderer.invoke('profile:create', data),
  deleteProfile: (id) => ipcRenderer.invoke('profile:delete', id),
  selectProfile: (id) => ipcRenderer.invoke('profile:select', id),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  launch: (profileId) => ipcRenderer.invoke('minecraft:launch', profileId),
  searchMods: (query, profileId) => ipcRenderer.invoke('modrinth:search', { query, profileId }),
  installMod: (projectId, profileId) => ipcRenderer.invoke('modrinth:install', { projectId, profileId }),
  listMods: (profileId) => ipcRenderer.invoke('mods:list', profileId),
  removeMod: (filename, profileId) => ipcRenderer.invoke('mods:remove', { filename, profileId }),
  openInstanceFolder: (profileId) => ipcRenderer.invoke('folder:open', profileId),
  onLaunchEvent: (callback) => {
    ipcRenderer.removeAllListeners('minecraft:event');
    ipcRenderer.on('minecraft:event', (_event, payload) => callback(payload));
  }
});
