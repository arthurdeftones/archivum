const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(app.getPath('userData'), '.env') });
const { startServer } = require('./server');

const ICON_PATH = path.join(__dirname, 'build', 'icon.png');

let mainWindow;
let httpServer;

async function createWindow() {
  const userData = app.getPath('userData');

  const { url, server } = await startServer({
    port: 0,
    dataDir: path.join(userData, 'data'),
    uploadsDir: path.join(userData, 'uploads'),
    publicDir: path.join(__dirname, 'public')
  });
  httpServer = server;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#ede6d6',
    title: 'Archivum',
    ...(fs.existsSync(ICON_PATH) ? { icon: ICON_PATH } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadURL(url);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (httpServer) httpServer.close();
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
