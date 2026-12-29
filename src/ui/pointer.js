// Захоплення курсора для огляду мишею.
import { pc } from '../core/device.js';
import { cv } from '../render/renderer.js';

export const locked = () => document.pointerLockElement === cv;

let fails = 0,
  works = false;

// Деякі вікна (вбудовані сторінки) не дозволяють захопити курсор. Тоді огляд лишається перетягуванням.
export const canLock = () => pc() && !!cv.requestPointerLock && (works || fails < 2);

export const refreshPointer = () => document.body.classList.toggle('free', canLock() && !locked());

const failed = () => {
  if (!works) fails++;
  refreshPointer();
};

export function lock() {
  if (!canLock() || locked()) return;
  try {
    const p = cv.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch (e) {
    failed();
  }
}

export function unlock() {
  if (locked()) document.exitPointerLock();
}

export function initPointer(onRelease) {
  document.addEventListener('pointerlockchange', () => {
    if (locked()) works = true;
    else onRelease();
    refreshPointer();
  });
  document.addEventListener('pointerlockerror', failed);
  refreshPointer();
}
