const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexusDesktop', {
  isDesktop: true,
  getAutoStart: () => ipcRenderer.invoke('nexus:get-autostart'),
  setAutoStart: (enabled) => ipcRenderer.invoke('nexus:set-autostart', Boolean(enabled)),
  onTrayToggleMute: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = () => callback();
    ipcRenderer.on('nexus:tray-toggle-mute', handler);
    return () => ipcRenderer.removeListener('nexus:tray-toggle-mute', handler);
  },
  onTrayRestartVoice: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = () => callback();
    ipcRenderer.on('nexus:tray-restart-voice', handler);
    return () => ipcRenderer.removeListener('nexus:tray-restart-voice', handler);
  },
});
