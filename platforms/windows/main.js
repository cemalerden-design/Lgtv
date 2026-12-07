// Bora IPTV Player — Windows (Electron) ana süreç
// Ortak web uygulamasını (app/) bir pencerede açar ve 1920×1080 arayüzü pencere boyutuna ölçekler.
const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('path');

// Bazı IPTV sunucuları "Electron" içeren tarayıcı kimliğini reddediyor: normal Chrome kimliği kullan
app.userAgentFallback = app.userAgentFallback.replace(/\s*(Electron|bora-iptv[^ ]*)\/\S+/gi, '');

let win;
function fit() {
  if (!win) return;
  const [w, h] = win.getContentSize();
  win.webContents.setZoomFactor(Math.min(w / 1920, h / 1080));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 960, minHeight: 540,
    backgroundColor: '#070a14', title: 'Bora IPTV Player',
    icon: path.join(__dirname, 'app', 'largeIcon-v2.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      // IPTV sunucuları CORS başlığı göndermiyor; TV'deki gibi doğrudan erişim için kapalı
      webSecurity: false,
      backgroundThrottling: false
    }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.on('did-finish-load', fit);
  win.on('resize', fit);
  win.on('enter-full-screen', fit);
  win.on('leave-full-screen', fit);
  // Dış bağlantılar varsayılan tarayıcıda açılsın
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

ipcMain.on('toggle-fullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); });
ipcMain.on('quit', () => app.quit());

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
