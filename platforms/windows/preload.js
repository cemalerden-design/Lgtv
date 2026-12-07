// Web uygulamasına platform bilgisini ve birkaç masaüstü komutunu verir
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('BORA', {
  platform: 'desktop',
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  quit: () => ipcRenderer.send('quit')
});
