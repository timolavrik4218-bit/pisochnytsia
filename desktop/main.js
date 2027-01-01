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

const save = () => {
  try {
    fs.writeFileSync(FILE, JSON.stringify(conf));
  } catch (e) {
    console.warn(e);
  }
};

const was = { vrr: !!conf.vrr, dlss: !!conf.dlss };

// На ноутбуках із двома відеокартами гра має брати потужнішу.
app.commandLine.appendSwitch('force_high_performance_gpu');

// G-Sync і FreeSync підлаштовують екран під гру, лише коли вона сама не чекає на екран.
if (was.vrr) {
  app.commandLine.appendSwitch('disable-gpu-vsync');
  app.commandLine.appendSwitch('disable-frame-rate-limit');
}

/* DLSS: модуль dlss/dlss.cc бачить виклики Direct3D лише тоді, коли відеокартою керує цей самий процес */

const DLSS = app.isPackaged ? path.join(process.resourcesPath, 'dlss') : path.join(__dirname, 'dlss/bin');

let dlss = null,
  broke = ''; // чому модуль не запустився

// Другий екземпляр гри одразу закриється, тож міток не чіпає.
const first = app.requestSingleInstanceLock();

if (first && was.dlss) {
  // Мітка зникає, щойно DLSS показав кадри. Якщо минулого разу вона лишилася, гра тоді впала: цього разу без DLSS.
  if (conf.trying) {
    was.dlss = conf.dlss = false;
    was.fell = true;
    conf.trying = false;
    save();
  } else {
    try {
      const m = require(path.join(DLSS, 'dlss.node')),
        logs = path.join(app.getPath('userData'), 'dlss');
      fs.mkdirSync(logs, { recursive: true });
      if (m.start(DLSS, logs)) {
        dlss = m;
        conf.trying = true;
        save();
        app.commandLine.appendSwitch('in-process-gpu');
      } else broke = 'hook';
    } catch (e) {
      console.warn(e);
      broke = 'module';
    }
  }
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
  if ('dlss' in o) conf.dlss = !!o.dlss;
  save();
});

const calm = () => {
  if (!conf.trying) return;
  conf.trying = false;
  save();
};

ipcMain.handle('dlss', (e) => {
  if (!ours(e)) return null;
  if (!dlss) return { failed: true, step: broke || 'off', code: 0, hooks: 0 };
  const hooks = dlss.arm(),
    s = JSON.parse(dlss.state());
  if (s.frames > 60 || s.bad > 20) calm();
  return { ...s, hooks };
});

// Закрили самі, ще до перших кадрів: це не падіння.
app.on('before-quit', calm);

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

if (!first) app.quit();
else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(open);
  app.on('window-all-closed', () => app.quit());
}
