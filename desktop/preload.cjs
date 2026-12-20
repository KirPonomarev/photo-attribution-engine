const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('paeMac', process.platform === 'darwin');
contextBridge.exposeInMainWorld('paeWindow', (command) => {
  if (['close', 'minimize', 'maximize'].includes(command)) ipcRenderer.send('pae-window', command);
});
