const { app, BrowserWindow, ipcMain, Menu, screen } = require('electron');
const { join } = require('node:path');
const isMac = process.platform === 'darwin';

function create() {
  const { width: w, height: h } = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.round(Math.max(756, Math.min(960, w - 48)));
  const win = new BrowserWindow({
    title: 'Photo Attribution Engine',
    width,
    height: Math.max(426, Math.min(520, h - 48)),
    minWidth: 756,
    minHeight: 426,
    ...(isMac ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 14, y: 11 } } : { frame: false }),
    show: false,
    backgroundColor: '#303b37',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      partition: 'pae-local',
    },
  });
  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.session.setPermissionRequestHandler((_contents, permission, reply) =>
    reply(permission === 'clipboard-sanitized-write'),
  );
  contents.session.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (_info, done) => done({ cancel: true }),
  );
  win.once('ready-to-show', () => win.show());
  void win.loadFile(join(__dirname, 'index.html'));
}
ipcMain.on('pae-window', (event, cmd) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || event.senderFrame !== win.webContents.mainFrame) return;
  if (cmd === 'close') win.close();
  if (cmd === 'minimize') win.minimize();
  if (cmd === 'maximize') {
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  }
});
app.whenReady().then(() => {
  Menu.setApplicationMenu(
    isMac
      ? Menu.buildFromTemplate([
          { role: 'appMenu' },
          {
            label: 'Правка',
            submenu: [
              { role: 'undo' },
              { role: 'redo' },
              { type: 'separator' },
              { role: 'cut' },
              { role: 'copy' },
              { role: 'paste' },
              { role: 'selectAll' },
            ],
          },
          { label: 'Окно', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }] },
        ])
      : null,
  );
  create();
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) create();
  });
});
app.on('window-all-closed', () => app.quit());
