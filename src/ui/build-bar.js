// Смужка над панеллю: матеріали для «Будівництва» кольори для «Фарби» або кнопки «Пульта».
import { S } from '../core/state.js';
import { $ } from '../core/dom.js';
import { BM } from '../entities/blocks.js';
import { PAL } from '../entities/modifiers.js';
import { ownColor, ownPaint, pickOwn } from './color.js';
import { remoteBar } from '../tools/remote.js';
import { curTool } from './hotbar.js';

export let bmat = 0;

let paint = 'all'; // 'all' — по колу, 'own' — свій колір, інакше номер у PAL

export function choosePaint(p) {
  paint = p;
  renderMats();
}

// Колір, який поставить «Фарба» на предмет із кольором now.
export function nextPaint(now) {
  if (paint === 'own') return ownPaint();
  return paint === 'all' ? ((now < PAL.length ? now : 0) + 1) % PAL.length : paint;
}

function button(on, color, name, f) {
  const b = document.createElement('button');
  b.className = on ? 'on' : '';
  if (color) {
    const sw = document.createElement('i');
    sw.style.background = color;
    b.append(sw);
  }
  if (name) b.append(document.createTextNode(name));
  b.onclick = f;
  return b;
}

export function renderMats() {
  const el = $('#mats');
  el.innerHTML = '';
  if (curTool() === 'remote') {
    el.append(...remoteBar(button, renderMats));
    return;
  }
  if (curTool() !== 'paint') {
    BM.forEach((B, i) =>
      el.append(
        button(i === bmat, B.c, B.n, () => {
          bmat = i;
          renderMats();
        }),
      ),
    );
    return;
  }
  el.append(button(paint === 'all', '', 'По колу', () => choosePaint('all')));
  PAL.forEach((c, i) => {
    if (!i) return;
    const b = button(paint === i, '#' + c.toString(16).padStart(6, '0'), '', () => choosePaint(i));
    b.setAttribute('aria-label', 'Колір ' + i);
    el.append(b);
  });
  el.append(
    button(paint === 'own', ownColor(), 'Свій колір', () => {
      choosePaint('own');
      pickOwn();
    }),
    button(paint === 0, '', 'Змити', () => choosePaint(0)),
  );
}

let shown = '';

export function updMats() {
  const t = S.ctl ? '' : curTool(),
    on = t === 'build' || t === 'paint' || t === 'remote';
  document.body.classList.toggle('building', on);
  if (on && t !== shown) renderMats();
  shown = t;
}
