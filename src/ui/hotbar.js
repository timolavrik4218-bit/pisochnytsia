// Хотбар, інвентар, підказки.
import { words } from '../core/device.js';
import { S } from '../core/state.js';
import { $, toast } from '../core/dom.js';
import { SP } from '../entities/catalog.js';
import { TOOLS } from '../tools/catalog.js';
import { dropGrab } from '../tools/grab.js';
import { updMats } from './build-bar.js';
import { findE, iconHTML } from './icons.js';
import { toggle } from './panels.js';

const DEF_HOT = [
  ['tool', 'grab'],
  ['tool', 'use'],
  ['tool', 'launcher'],
  ['item', 'crate'],
  ['item', 'xbarrel'],
  ['item', 'ragdoll'],
  ['item', 'rocket'],
  ['item', 'drone'],
  ['item', 'car'],
].map(([t, id]) => ({ t, id }));

export let hot = DEF_HOT;

let sel = 0;

const saveHot = () => {
  try {
    localStorage.setItem('pis_hot', JSON.stringify(hot));
  } catch (e) {}
};

let slotTap = 0;

export function renderHot() {
  const el = $('#hot');
  el.innerHTML = '';
  hot.forEach((s, i) => {
    const o = findE(s);
    const b = document.createElement('button');
    b.className = 'slot' + (i === sel ? ' on' : '');
    b.setAttribute('aria-label', i + 1 + ': ' + (o ? o.name : 'порожньо'));
    b.innerHTML = (o ? iconHTML(o, s.t === 'tool') : '') + `<b>${i + 1}</b>`;
    b.onclick = () => {
      const now = performance.now(),
        dbl = i === sel && now - slotTap < 400;
      slotTap = now;
      selectSlot(i);
      if (dbl && !S.ctl && !$('#invSheet').classList.contains('on')) {
        renderInv();
        toggle('#invSheet', '#bInv');
      }
    };
    el.append(b);
  });
  updMats();
}

export function selectSlot(i) {
  sel = i;
  S.pick1 = null;
  renderHot();
  const s = hot[sel],
    o = findE(s);
  if (S.grab) dropGrab();
  if (!o) {
    showHint('Порожня клітинка. Відкрий інвентар, щоб покласти сюди щось.');
    return;
  }
  if (s.t === 'tool') showHint(o.hint || o.name);
  else showHint(o.name + ': торкнись місця, куди поставити.');
  if ($('#invSheet').classList.contains('on')) $('#invHelp').textContent = helpTxt();
}

export const stepSlot = (d) => selectSlot((sel + d + 9) % 9);

export const cur = () => hot[sel] || null;

export const curTool = () => {
  const s = cur();
  return s && s.t === 'tool' ? s.id : null;
};

let invTab = 'item';

const helpTxt = () =>
  `Вибери предмет, щоб покласти його в клітинку ${sel + 1}. Іншу клітинку вибирай у панелі внизу.`;

export function renderInv() {
  $('#tItems').classList.toggle('on', invTab === 'item');
  $('#tTools').classList.toggle('on', invTab === 'tool');
  $('#invHelp').textContent = helpTxt();
  const g = $('#invGrid');
  g.innerHTML = '';
  const list = invTab === 'item' ? SP : TOOLS;
  for (const o of list) {
    const b = document.createElement('button');
    const inHot = hot.some((s) => s && s.t === invTab && s.id === o.id);
    b.className = 'it' + (inHot ? ' in' : '');
    b.innerHTML = iconHTML(o, invTab === 'tool');
    const t = document.createElement('span');
    t.textContent = o.name;
    b.append(t);
    b.onclick = () => {
      hot[sel] = { t: invTab, id: o.id };
      saveHot();
      renderHot();
      renderInv();
      selectSlot(sel);
      toast(o.name + ' → клітинка ' + (sel + 1));
    };
    g.append(b);
  }
}

export function showHint(t) {
  const h = $('#hint');
  h.textContent = words(t);
  h.style.opacity = t ? 1 : 0;
  clearTimeout(showHint.t);
  showHint.t = setTimeout(() => (h.style.opacity = 0), 4500);
}

export function init() {
  try {
    const h = JSON.parse(localStorage.getItem('pis_hot') || 'null');
    if (Array.isArray(h) && h.length === 9) hot = h;
  } catch (e) {}
  $('#tItems').onclick = () => {
    invTab = 'item';
    renderInv();
  };
  $('#tTools').onclick = () => {
    invTab = 'tool';
    renderInv();
  };
}
