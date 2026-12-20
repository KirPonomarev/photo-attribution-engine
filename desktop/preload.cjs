const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('paeWindow', (command) => {
  if (['close', 'minimize', 'maximize'].includes(command)) ipcRenderer.send('pae-window', command);
});
