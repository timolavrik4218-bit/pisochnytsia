// Смужка над панеллю: матеріали для «Будівництва» кольори для «Фарби» або кнопки «Пульта».
import { S } from '../core/state.js';
import { PCOL, closePortals, crossUI, portalOpen, portalPick, setPortalPick } from '../game/portals.js';
import { pc } from '../core/device.js';
import { $ } from '../core/dom.js';
import { BM } from '../entities/blocks.js';
import { PAL } from '../entities/modifiers.js';
import { ownColor, ownPaint, pickOwn } from './color.js';
import { remoteBar } from '../tools/remote.js';
import { curTool } from './hotbar.js';

export let bmat = 0;

// Колір для «Фарбобомби».
export const curPaint = () => (paint === 'all' ? 1 + ((Math.random() * 6) | 0) : nextPaint(0));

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
  if (curTool() === 'teleport') {
    const css = (c) => '#' + PCOL[c].toString(16).padStart(6, '0'),
      pick = (c, name) =>
        button(portalPick() === c, c < 0 ? '' : css(c), name + (c >= 0 && portalOpen(c) ? ' ✓' : ''), () => {
          setPortalPick(c);
          renderMats();
        });
    el.append(pick(-1, pc() ? 'ЛКМ синій, ПКМ помаранчевий' : 'По черзі'), pick(0, 'Синій'), pick(1, 'Помаранчевий'), button(false, '', pc() ? 'Закрити · R' : 'Закрити', () => closePortals(true)));
    return;
  }
  if (!['paint', 'area'].includes(curTool())) {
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

S.portalUI = () => {
  crossUI();
  if (curTool() === 'teleport' && !S.ctl) renderMats();
};

let shown = '';

export function updMats() {
  const t = S.ctl ? '' : curTool(),
    on = t === 'build' || t === 'paint' || t === 'remote' || t === 'teleport';
  document.body.classList.toggle('building', on);
  document.body.classList.toggle('portaling', t === 'teleport');
  if (on && t !== shown) renderMats();
  shown = t;
}
