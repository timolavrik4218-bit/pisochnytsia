// Хотбар, інвентар, підказки.
import { snd } from '../audio/audio.js';
import { words } from '../core/device.js';
import { S } from '../core/state.js';
import { $, toast } from '../core/dom.js';
import { SP } from '../entities/catalog.js';
import { TOOLS } from '../tools/catalog.js';
import { dropGrab } from '../tools/grab.js';
import { updMats } from './build-bar.js';
import { findE, iconHTML } from './icons.js';
import { CATS } from './inventory-groups.js';
import { closeSheets, toggle } from './panels.js';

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
        dbl = i === sel && now - slotTap < 400,
        open = $('#invSheet').classList.contains('on');
      slotTap = now;
      // Вибрали клітинку при відкритому інвентарі — отже, розкладають панель.
      if (open) sorting = true;
      selectSlot(i);
      if (dbl && !S.ctl && !open) openInv();
    };
    el.append(b);
  });
  updMats();
}

export function selectSlot(i) {
  snd('slot', { vol: 0.4, gap: 30 });
  sel = i;
  if (hot[i]) last[hot[i].t] = i;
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

let invTab = 'item',
  sorting = false; // розкладаємо панель: після вибору інвентар не закривається

const cat = { item: 'Усі', tool: 'Усі' };

const last = { item: 3, tool: 0 }; // клітинки, де востаннє тримали предмет та інструмент

// Куди ляже вибране: предмет не витісняє інструмент із рук, а інструмент — предмет.
function slotFor(t) {
  if (sorting || !hot[sel] || hot[sel].t === t) return sel;
  if (hot[last[t]] && hot[last[t]].t === t) return last[t];
  const i = hot.findIndex((s) => !s || s.t === t);
  return i < 0 ? sel : i;
}

export function openInv() {
  sorting = false;
  $('#invFind').value = '';
  renderInv();
  toggle('#invSheet', '#bInv');
}

export function resetHot() {
  hot = DEF_HOT.map((s) => ({ ...s }));
  saveHot();
  selectSlot(0);
  toast('Клітинки знову звичайні');
}

const helpTxt = () =>
  sorting
    ? `Розкладаєш панель: вибране ляже в клітинку ${sel + 1}, інвентар лишиться відкритим.`
    : `Торкнись, щоб узяти в клітинку ${slotFor(invTab) + 1}. Щоб розкласти кілька, спершу вибери клітинку внизу.`;

// Узяти предмет чи інструмент у руки.
function choose(t, o) {
  const at = hot.findIndex((s) => s && s.t === t && s.id === o.id);
  if (at >= 0 && !sorting) sel = at; // уже є в панелі
  else {
    sel = slotFor(t);
    if (at >= 0) hot[at] = hot[sel]; // міняємо клітинки місцями
    hot[sel] = { t, id: o.id };
    saveHot();
  }
  selectSlot(sel);
  if (sorting) {
    renderInv();
    toast(o.name + ' → клітинка ' + (sel + 1));
  } else closeSheets();
}

// Що показати: знайдене серед усього або вибрану категорію вкладки.
function listed() {
  const q = $('#invFind').value.trim().toLowerCase(),
    of = (t) => (t === 'item' ? SP : TOOLS).map((o) => [t, o]);
  if (q) return [...of('item'), ...of('tool')].filter(([, o]) => o.name.toLowerCase().includes(q));
  const c = cat[invTab],
    ids = CATS[invTab][c];
  if (c === 'Усі') return of(invTab);
  if (ids) return ids.map((id) => [invTab, findE({ t: invTab, id })]).filter(([, o]) => o);
  return of(invTab).filter(([, o]) => extra(invTab, o));
}

const known = { item: new Set(Object.values(CATS.item).flat()), tool: new Set(Object.values(CATS.tool).flat()) };

const extra = (t, o) => !known[t].has(o.id);

function renderCats() {
  const el = $('#invCats'),
    left = el.scrollLeft,
    names = ['Усі', ...Object.keys(CATS[invTab])];
  if ((invTab === 'item' ? SP : TOOLS).some((o) => extra(invTab, o))) names.push('З плагінів');
  if (!names.includes(cat[invTab])) cat[invTab] = 'Усі';
  el.innerHTML = '';
  for (const n of names) {
    const b = document.createElement('button');
    b.textContent = n;
    b.className = n === cat[invTab] && !$('#invFind').value.trim() ? 'on' : '';
    b.onclick = () => {
      cat[invTab] = n;
      $('#invFind').value = '';
      renderInv();
      $('#invSheet .pane').scrollTop = 0;
    };
    el.append(b);
  }
  el.scrollLeft = left;
}

export function renderInv() {
  $('#tItems').classList.toggle('on', invTab === 'item');
  $('#tTools').classList.toggle('on', invTab === 'tool');
  renderCats();
  const g = $('#invGrid'),
    list = listed();
  $('#invHelp').textContent = list.length ? helpTxt() : 'Нічого не знайдено. Спробуй інше слово.';
  g.innerHTML = '';
  for (const [t, o] of list) {
    const b = document.createElement('button'),
      n = hot.findIndex((s) => s && s.t === t && s.id === o.id);
    b.className = 'it' + (n >= 0 ? ' in' : '');
    b.innerHTML = iconHTML(o, t === 'tool') + (n >= 0 ? `<b>${n + 1}</b>` : '');
    const s = document.createElement('span');
    s.textContent = o.name;
    b.append(s);
    b.onclick = () => choose(t, o);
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
  for (const [id, t] of [['#tItems', 'item'], ['#tTools', 'tool']])
    $(id).onclick = () => {
      invTab = t;
      $('#invFind').value = '';
      $('#invCats').scrollLeft = 0;
      renderInv();
      $('#invSheet .pane').scrollTop = 0;
    };
  $('#bLuck').onclick = () => {
    const l = SP.filter((o) => !hot.some((s) => s && s.t === 'item' && s.id === o.id)),
      o = l[(Math.random() * l.length) | 0];
    choose('item', o);
    toast('Випало: ' + o.name);
  };
  $('#invFind').oninput = renderInv;
  $('#invFind').onkeydown = (ev) => {
    if (ev.key !== 'Enter') return;
    ev.target.blur();
    const l = $('#invFind').value.trim() ? listed() : [];
    if (l.length === 1) choose(...l[0]);
  };
}
