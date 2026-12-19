'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kingdomDesktop', Object.freeze({
  isElectron: true,
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke('kingdom:toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('kingdom:is-fullscreen'),
}));
