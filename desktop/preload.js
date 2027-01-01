// За цим об'єктом гра впізнає, що її запущено з exe (src/core/exe.js).
const { contextBridge, ipcRenderer } = require('electron');

const arg = process.argv.find((a) => a.startsWith('--pis='));

if (arg && location.host === 'pisochnytsia.onrender.com')
  contextBridge.exposeInMainWorld('pisExe', {
    ...JSON.parse(arg.slice(6)), // v — версія програми, vrr — чи запущено з G-Sync
    hz: () => ipcRenderer.invoke('hz'),
    set: (o) => ipcRenderer.invoke('set', o),
    restart: () => ipcRenderer.send('restart'),
  });
