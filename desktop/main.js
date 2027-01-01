// Вікно гри для Windows.
// Гра лежить усередині програми, але відкривається під адресою сайту:
// тоді сервер кімнат пускає гравця, а посилання-запрошення ведуть на справжній сайт.
const { app, BrowserWindow, Menu, ipcMain, protocol, net, screen, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const SITE = 'pisochnytsia.onrender.com';
// У готовій програмі гра лежить поруч, а під час розробки — у теці dist.
const ROOT = path.join(__dirname, app.isPackaged ? 'game' : '../dist');
const FILE = path.join(app.getPath('userData'), 'exe.json');

/* Налаштування, які діють лише від запуску */

let conf = {};

try {
  conf = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch (e) {
  // перший запуск
}

const was = { vrr: !!conf.vrr };

// На ноутбуках із двома відеокартами гра має брати потужнішу.
app.commandLine.appendSwitch('force_high_performance_gpu');

// G-Sync і FreeSync підлаштовують екран під гру, лише коли вона сама не чекає на екран.
if (was.vrr) {
  app.commandLine.appendSwitch('disable-gpu-vsync');
  app.commandLine.appendSwitch('disable-frame-rate-limit');
}

/* Вікно */

let win = null;

function open() {
  Menu.setApplicationMenu(null);
  protocol.handle('https', (req) => {
    const u = new URL(req.url);
    if (u.host !== SITE) return net.fetch(req, { bypassCustomProtocolHandlers: true });
    const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT + path.sep)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(f).href).catch(() => new Response('', { status: 404 }));
  });
  win = new BrowserWindow({
    width: 1280,
    height: 720,
    show: false,
    backgroundColor: '#1b2430',
    title: 'Пісочниця',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: ['--pis=' + JSON.stringify({ v: app.getVersion(), ...was })],
    },
  });
  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
    if (was.vrr) win.setFullScreen(true);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (new URL(url).host !== SITE) e.preventDefault();
  });
  win.webContents.on('before-input-event', (e, k) => {
    if (k.type === 'keyDown' && k.key === 'F11') win.setFullScreen(!win.isFullScreen());
  });
  win.on('closed', () => (win = null));
  win.loadURL('https://' + SITE + '/');
}

/* Що може попросити гра */

const ours = (e) => win && e.sender === win.webContents && new URL(e.senderFrame.url).host === SITE;

// Частота екрана, на якому стоїть вікно.
ipcMain.handle('hz', (e) => (ours(e) ? screen.getDisplayMatching(win.getBounds()).displayFrequency || 60 : 0));

ipcMain.handle('set', (e, o) => {
  if (!ours(e) || !o) return;
  if ('vrr' in o) conf.vrr = !!o.vrr;
  fs.writeFileSync(FILE, JSON.stringify(conf));
});

ipcMain.on('restart', (e) => {
  if (!ours(e)) return;
  // Переносний exe розпаковує гру в тимчасову теку, а після гри прибирає її. Тож запускаємо саме його
  // й не з тієї теки: app.relaunch лишає там свій процес, і Windows не дає її видалити.
  const exe = process.env.PORTABLE_EXECUTABLE_FILE;
  if (exe) {
    app.once('quit', () => {
      spawn(exe, process.argv.slice(1), { cwd: path.dirname(exe), detached: true, stdio: 'ignore' }).unref();
    });
  } else app.relaunch();
  app.quit();
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(open);
  app.on('window-all-closed', () => app.quit());
}
