// Відкриття панелей, повний екран.
import { S } from '../core/state.js';
import { $, toast } from '../core/dom.js';
import { ents, hist, removeEnt } from '../entities/core.js';
import { clearAll } from '../game/saves.js';
import { renderPl } from '../plugins/plugins.js';
import { renderInv } from './hotbar.js';
import { unlock } from './pointer.js';

export function closeSheets() {
  for (const s of ['#invSheet', '#plugSheet', '#menuSheet']) $(s).classList.remove('on');
  for (const b of ['#bInv', '#bPlug', '#bMenu']) $(b).classList.remove('on');
}

export const sheetOpen = () => !!document.querySelector('.sheet.on');

export function toggle(sheet, btn) {
  const on = !$(sheet).classList.contains('on');
  closeSheets();
  if (document.activeElement) document.activeElement.blur();
  if (on) {
    unlock();
    $(sheet).classList.add('on');
    $(btn).classList.add('on');
  }
}

function goFull() {
  const d = document.documentElement,
    rq = d.requestFullscreen || d.webkitRequestFullscreen;
  if (!rq) {
    toast('Браузер не підтримує повний екран. Просто поверни телефон.');
    return;
  }
  try {
    Promise.resolve(rq.call(d))
      .then(() =>
        screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape') : null,
      )
      .catch(() => toast('Браузер не дозволив повний екран. Просто поверни телефон.'));
  } catch (e) {
    toast('Просто поверни телефон горизонтально.');
  }
}

export const portrait = matchMedia('(orientation:portrait) and (pointer:coarse)');

export const pillRow = (id, items, cur, fn) => {
  const r = $(id);
  r.innerHTML = '';
  items.forEach((n, i) => {
    const b = document.createElement('button');
    b.className = 'pill' + (i === cur ? ' on' : '');
    b.textContent = n;
    b.onclick = () => fn(i);
    r.append(b);
  });
};

export function init() {
  $('#bInv').onclick = () => {
    if (S.ctl) return;
    renderInv();
    toggle('#invSheet', '#bInv');
  };
  $('#bPlug').onclick = () => {
    renderPl();
    toggle('#plugSheet', '#bPlug');
  };
  $('#bCloseI').onclick = closeSheets;
  $('#pClose').onclick = closeSheets;
  $('#bClear').onclick = () => {
    clearAll();
    closeSheets();
    toast('Усе прибрано');
  };
  $('#bUndo').onclick = () => {
    while (hist.length) {
      const e = hist.pop();
      if (!e.dead) {
        if (e.grp) {
          for (const x of ents.slice()) if (x.grp === e.grp) removeEnt(x);
        } else removeEnt(e);
        toast('Прибрано: ' + e.kind);
        return;
      }
    }
    toast('Немає що скасовувати');
  };
  $('#bFull').onclick = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen && document.exitFullscreen();
    } else goFull();
  };
  $('#bRot').onclick = goFull;
}
