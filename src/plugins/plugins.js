// Завантаження, запуск і список плагінів.
import { $, toast } from '../core/dom.js';
import { api } from './api.js';
import EX from '../../plugins/trampoline-meteor-plugin.js?raw';
import EX2 from '../../plugins/ufo-plugin.js?raw';

import DRONE from '../../plugins/cargo-drone-plugin.js?raw';
import NUKE from '../../plugins/super-nuke-plugin.js?raw';
import CANNON from '../../plugins/mega-cannon-plugin.js?raw';

// Плагіни, що входять у гру. Запускаються першими, тож копія зі списку гравця вдруге не ввімкнеться.
export const BUILTIN = [
  { name: 'Вантажний дрон', code: DRONE },
  { name: 'Цар-бомба', code: NUKE },
  { name: 'Мегагармата', code: CANNON },
];

export let plugins = [];

const savePl = () => {
  try {
    localStorage.setItem('pis_plugins', JSON.stringify(plugins));
  } catch (e) {}
};

export function runPlugin(pl) {
  try {
    new Function('api', pl.code)(api);
    return null;
  } catch (err) {
    return err.message || String(err);
  }
}

export function renderPl() {
  const l = $('#plist');
  l.innerHTML = '';
  if (!plugins.length) {
    const p = document.createElement('p');
    p.textContent = 'Плагінів ще немає. Встав приклад, щоб спробувати.';
    l.append(p);
    return;
  }
  plugins.forEach((pl, i) => {
    const r = document.createElement('div');
    r.className = 'pl';
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.checked = pl.on;
    c.setAttribute('aria-label', 'Увімкнути ' + pl.name);
    c.onchange = () => {
      pl.on = c.checked;
      savePl();
      if (pl.on) {
        const e = runPlugin(pl);
        if (e) $('#pErr').textContent = pl.name + ': ' + e;
      } else toast('Вимкнеться після перезапуску гри');
    };
    const s = document.createElement('span');
    s.textContent = pl.name;
    const d = document.createElement('button');
    d.className = 'pill';
    d.textContent = 'Видалити';
    d.onclick = () => {
      plugins.splice(i, 1);
      savePl();
      renderPl();
      toast('Плагін видалено. Перезапусти гру, щоб він зник повністю.');
    };
    r.append(c, s, d);
    l.append(r);
  });
}

export function init() {
  try {
    plugins = JSON.parse(localStorage.getItem('pis_plugins') || '[]') || [];
  } catch (e) {
    plugins = [];
  }
  $('#pEx').onclick = () => {
    $('#pCode').value = EX;
    $('#pName').value = 'Батут і метеорит';
  };
  $('#pEx2').onclick = () => {
    $('#pCode').value = EX2;
    $('#pName').value = 'НЛО';
  };
  $('#pAdd').onclick = () => {
    const code = $('#pCode').value.trim(),
      name = $('#pName').value.trim() || 'Плагін ' + (plugins.length + 1);
    if (!code) {
      $('#pErr').textContent = 'Встав код плагіна.';
      return;
    }
    const pl = { name, code, on: true };
    const err = runPlugin(pl);
    if (err) {
      $('#pErr').textContent = 'Помилка: ' + err;
      return;
    }
    $('#pErr').textContent = '';
    plugins.push(pl);
    savePl();
    renderPl();
    $('#pCode').value = '';
    $('#pName').value = '';
  };
  $('#pReload').onclick = () => location.reload();
}
