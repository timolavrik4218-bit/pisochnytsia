// Вибір будь-якого кольору. Свій колір зберігається в e.paint як OWN + 0xRRGGBB, тож іде і в збереження, і до друзів.
import { $ } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { OWN, applyPaint } from '../entities/modifiers.js';
import { mpClaim } from '../multiplayer/room.js';
import { renderMats } from './build-bar.js';

export const ownColor = () => (/^#[0-9a-f]{6}$/i.test(SET.col) ? SET.col : '#8ee01a');

export const ownPaint = () => OWN + parseInt(ownColor().slice(1), 16);

export function setOwn(c) {
  SET.col = c;
  saveSet();
}

let target = null;

function open(value) {
  if (document.pointerLockElement) document.exitPointerLock();
  const i = $('#colorPick');
  i.value = value;
  i.click();
}

// Палітра браузера для одного предмета.
export function pickColor(e) {
  target = e;
  open(e.paint >= OWN ? '#' + (e.paint - OWN).toString(16).padStart(6, '0') : ownColor());
}

// Палітра для інструмента «Фарба».
export function pickOwn() {
  target = null;
  open(ownColor());
}

export function init() {
  $('#colorPick').oninput = (ev) => {
    setOwn(ev.target.value);
    renderMats();
    if (!target || target.dead) return;
    mpClaim(target);
    target.paint = ownPaint();
    applyPaint(target);
  };
}
