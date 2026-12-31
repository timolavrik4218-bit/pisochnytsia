// Відкриття панелей, повний екран.
import { snd } from '../audio/audio.js';
import { S } from '../core/state.js';
import { $, toast } from '../core/dom.js';
import { ents, hist, removeEnt } from '../entities/core.js';
import { clearAll } from '../game/saves.js';
import { openInv } from './hotbar.js';
import { unlock } from './pointer.js';

export function closeSheets() {
  for (const s of ['#invSheet', '#menuSheet']) $(s).classList.remove('on');
  for (const b of ['#bInv', '#bMenu']) $(b).classList.remove('on');
}

export const sheetOpen = () => !!document.querySelector('.sheet.on');

export function toggle(sheet, btn) {
  const on = !$(sheet).classList.contains('on');
  closeSheets();
  snd(on ? 'open' : 'close', { vol: 0.5 });
  if (document.activeElement) document.activeElement.blur();
  if (on) {
    unlock();
    $(sheet).classList.add('on');
    $(btn).classList.add('on');
  }
}

// Кнопка, яка стирає щось: спрацьовує лише з другого натискання.
export function twice(b, ask, f) {
  let t = 0,
    was;
  const back = () => {
    t = 0;
    b.textContent = was;
    b.classList.remove('red');
  };
  b.onclick = () => {
    if (t) {
      clearTimeout(t);
      back();
      f();
      return;
    }
    was = b.textContent;
    b.textContent = ask;
    b.classList.add('red');
    t = setTimeout(back, 2500);
  };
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
    if (!S.ctl) openInv();
  };
  $('#bCloseI').onclick = closeSheets;
  for (const b of ['#bClear', '#mClear'])
    twice($(b), 'Точно прибрати?', () => {
      clearAll();
      closeSheets();
      toast('Усе прибрано');
    });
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
