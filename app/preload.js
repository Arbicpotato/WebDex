const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dexStore', {
  get: () => ipcRenderer.invoke('get'),
  set: items => ipcRenderer.invoke('set', items),
  remove: key => ipcRenderer.invoke('remove', key),
});
contextBridge.exposeInMainWorld('dexWin', action => ipcRenderer.send('win', action));
