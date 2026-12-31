// Джойстик, клавіатура, миша, дотики.
import * as THREE from 'three';
import { pc, toggleKeys } from '../core/device.js';
import { nextFx } from '../render/screen-fx.js';
import { S } from '../core/state.js';
import { audioInit, snd } from '../audio/audio.js';
import { $ } from '../core/dom.js';
import { hitAt } from '../core/raycast.js';
import { SET } from '../core/settings.js';
import { setFrozen } from '../entities/modifiers.js';
import { closePortals, shootPortal } from '../game/portals.js';
import { setWalk, walk } from '../game/walk.js';
import { mpChat, mpClaim } from '../multiplayer/room.js';
import { setFlash } from '../render/flashlight.js';
import { cv } from '../render/renderer.js';
import { lz } from '../tools/beams.js';
import { beam, dropGrab } from '../tools/grab.js';
import { pressRemote } from '../tools/remote.js';
import { tap, useAt } from '../tools/tap.js';
import { exitCtl } from '../vehicles/control.js';
import { awaken } from '../world/forest.js';
import { curTool, selectSlot, stepSlot } from './hotbar.js';
import { closeSheets, sheetOpen } from './panels.js';
import { chuteKey, dash, toggleThird } from '../game/moves.js';
import { pauseKey } from '../game/tempo.js';
import { blink, rewind, shout, slam, toggleAuto } from '../game/abilities.js';
import { goHome } from '../game/home.js';
import { toggleSelfie, zoomHold, zoomK } from './view.js';
import { markKey, photo, toggleMini } from './overlay.js';
import { canLock, initPointer, lock, locked } from './pointer.js';

// x, y, up, dn — підсумок із клавіатурою (рахує головний цикл); t* — лише дотики.
export const joy = { x: 0, y: 0, tx: 0, ty: 0, id: null };

export const keys = { up: false, dn: false, tup: false, tdn: false, far: false, near: false };

export const kb = {};

const jb = $('#joy');

const jk = $('#knob');

let joyT = 0;

function jmove(ev) {
  const r = jb.getBoundingClientRect();
  let dx = ev.clientX - (r.left + r.width / 2),
    dy = ev.clientY - (r.top + r.height / 2);
  const m = r.width / 2 - 14,
    l = Math.hypot(dx, dy);
  if (l > m) {
    dx *= m / l;
    dy *= m / l;
  }
  joy.tx = dx / m;
  joy.ty = -dy / m;
  jk.style.transform = `translate(${dx}px,${dy}px)`;
}

const jend = (ev) => {
  if (ev.pointerId === joy.id) {
    joy.id = null;
    joy.tx = joy.ty = 0;
    jk.style.transform = '';
  }
};

export const ptrs = new Map();

let wheelT = 0;

const pend = (ev) => {
  const p = ptrs.get(ev.pointerId);
  if (!p) return;
  ptrs.delete(ev.pointerId);
  if (p.done) return;
  if (p.hold) {
    if (S.hold && S.hold.id === ev.pointerId) {
      S.hold = null;
      lz.visible = false;
    }
    return;
  }
  if (p.grab) {
    if (S.grab && S.grab.id === ev.pointerId) dropGrab();
    return;
  }
  if (
    ev.type === 'pointerup' &&
    Math.hypot(p.x - p.sx, p.y - p.sy) < 10 &&
    performance.now() - p.t < 350 &&
    !S.ctl
  )
    tap(p.x, p.y);
};

// Кнопка техніки: будь-яка за номером або n-та бойова (червона).
function press(sel, n) {
  const b = document.querySelectorAll('#dbar ' + sel)[n];
  if (b) b.click();
}

function look(dx, dy, k) {
  k *= zoomK();
  if (S.ctl) {
    S.lookT = performance.now();
    if (S.ctl.getYaw) S.ctl.look -= dx * 1.2 * k;
    else S.ctl.yaw -= dx * 1.2 * k;
    S.dpitch = Math.max(-1.1, Math.min(0.5, S.dpitch - dy * 0.8 * k));
  } else {
    S.yaw -= dx * k;
    S.pitch = Math.max(-1.5, Math.min(1.5, S.pitch - dy * k));
  }
}

// Вікно втратило курсор чи фокус: нічого не має лишитися натиснутим.
function release() {
  for (const k in kb) kb[k] = false;
  if (S.grab) dropGrab();
  S.hold = null;
  lz.visible = false;
  zoomHold(false);
  ptrs.clear();
}

// Панель відкривається з вільним курсором, після закриття миша знову керує оглядом.
function sheetKey(btn) {
  $(btn).click();
  if (!sheetOpen()) lock();
}

const HOTKEYS = {
  KeyE: () => sheetKey('#bInv'),
  KeyM: () => sheetKey('#bMenu'),
  KeyF: () => (S.ctl ? exitCtl() : setWalk(!walk)),
  KeyZ: () => $('#bUndo').click(),
  KeyG: () => {
    snd(SET.flash ? 'switchOff' : 'switchOn', { vol: 0.5 });
    setFlash(!SET.flash);
  },
  KeyB: nextFx,
  KeyH: toggleKeys,
  KeyJ: () => pressRemote(0),
  KeyK: () => pressRemote(1),
  KeyL: () => pressRemote(2),
  KeyR: () => curTool() === 'teleport' && !S.ctl && closePortals(true),
  KeyT: mpChat,
  KeyQ: dash,
  KeyX: chuteKey,
  KeyV: toggleThird,
  KeyP: pauseKey,
  KeyI: toggleMini,
  KeyO: photo,
  KeyN: markKey,
  KeyY: blink,
  KeyU: rewind,
  Comma: slam,
  Period: shout,
  CapsLock: toggleAuto,
  Home: goHome,
  Backquote: toggleSelfie,
  Digit0: () => zoomHold(true),
  Escape: closeSheets,
};

export function init() {
  jb.addEventListener('pointerdown', (ev) => {
    audioInit();
    // Двічі торкнулися джойстика — ривок.
    const now = performance.now();
    if (now - joyT < 280) dash();
    joyT = now;
    joy.id = ev.pointerId;
    jb.setPointerCapture(ev.pointerId);
    jmove(ev);
  });
  jb.addEventListener('pointermove', (ev) => {
    if (ev.pointerId === joy.id) jmove(ev);
  });
  jb.addEventListener('pointerup', jend);
  jb.addEventListener('pointercancel', jend);
  for (const [id, k] of [
    ['#bUp', 'tup'],
    ['#bDn', 'tdn'],
    ['#bFar', 'far'],
    ['#bNear', 'near'],
  ]) {
    const el = $(id);
    const on = (ev) => {
        ev.preventDefault();
        keys[k] = true;
        el.classList.add('on');
      },
      off = () => {
        keys[k] = false;
        el.classList.remove('on');
      };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
  }
  addEventListener('keydown', (ev) => {
    if (ev.target.closest && ev.target.closest('textarea,input')) {
      if (ev.code === 'Escape' && ev.target.closest('.sheet')) closeSheets();
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    kb[ev.code] = true;
    if (/^(Arrow|Space)/.test(ev.code) && !sheetOpen()) ev.preventDefault();
    if (ev.repeat) return;
    const m = /^Digit([1-9])$/.exec(ev.code);
    if (m && S.ctl) press('button', +m[1] - 1);
    else if (m) selectSlot(+m[1] - 1);
    if (HOTKEYS[ev.code]) {
      ev.preventDefault();
      HOTKEYS[ev.code]();
    }
  });
  addEventListener('keyup', (ev) => {
    kb[ev.code] = false;
    if (ev.code === 'Digit0') zoomHold(false);
  });
  initPointer(release);
  addEventListener('blur', release);
  cv.addEventListener('contextmenu', (ev) => ev.preventDefault());
  // Права кнопка: «Дія», а з предметом у хапачі — закріпити його в повітрі.
  cv.addEventListener('mousedown', (ev) => {
    if (ev.button !== 2 || !pc()) return;
    const lk = locked();
    if (!lk && canLock()) return;
    if (S.ctl) press('.red', 1);
    else if (S.grab) {
      setFrozen(S.grab.part, true);
      dropGrab();
    } else if (curTool() === 'teleport') shootPortal(hitAt(lk ? innerWidth / 2 : ev.clientX, lk ? innerHeight / 2 : ev.clientY), 1);
    else useAt(lk ? innerWidth / 2 : ev.clientX, lk ? innerHeight / 2 : ev.clientY);
  });
  addEventListener(
    'wheel',
    (ev) => {
      if (ev.target.closest && ev.target.closest('.sheet,textarea,input')) return;
      const far = ev.deltaY < 0;
      if (S.grab) {
        S.grab.dist = Math.max(1.5, Math.min(45, S.grab.dist * (far ? 1.12 : 0.89)));
        return;
      }
      if (S.ctl) {
        S.ctl.camDist = Math.max(3, Math.min(20, (S.ctl.camDist || 4.5) * (far ? 0.9 : 1.1)));
        return;
      }
      const now = performance.now();
      if (now - wheelT < 70 || !ev.deltaY) return;
      wheelT = now;
      stepSlot(far ? -1 : 1);
    },
    { passive: true },
  );
  cv.addEventListener('pointerdown', (ev) => {
    audioInit();
    closeSheets();
    const mouse = ev.pointerType === 'mouse',
      lk = locked();
    if (mouse && ev.button) return;
    // Перше клацання на ПК лише захоплює курсор.
    if (mouse && !lk && canLock()) {
      lock();
      return;
    }
    const X = lk ? innerWidth / 2 : ev.clientX,
      Y = lk ? innerHeight / 2 : ev.clientY;
    try {
      cv.setPointerCapture(ev.pointerId);
    } catch (e) {}
    const p = {
      x: X,
      y: Y,
      sx: X,
      sy: Y,
      t: performance.now(),
      grab: false,
    };
    ptrs.set(ev.pointerId, p);
    if (!S.ctl && curTool() === 'grab' && !S.grab) {
      const h = hitAt(X, Y);
      if (h.wild != null) {
        h.ent = awaken(h.wild);
        h.part = 0;
      }
      if (h.ent) {
        const part = h.ent.parts[h.part];
        if (part && part.mass > 0) {
          mpClaim(h.ent);
          if (part.frozen) setFrozen(part, false);
          const bp = part.body.position;
          S.grab = {
            id: ev.pointerId,
            ent: h.ent,
            part,
            dist: h.distance,
            off: new THREE.Vector3(bp.x - h.point.x, bp.y - h.point.y, bp.z - h.point.z),
          };
          p.grab = true;
          snd('grab', { vol: 0.6 });
          beam.visible = true;
        }
      }
    }
    if (!S.ctl && (curTool() === 'laser' || curTool() === 'water') && !S.hold) {
      S.hold = { id: ev.pointerId, tool: curTool() };
      p.hold = true;
    }
    if (lk && !p.grab && !p.hold) {
      p.done = true;
      if (S.ctl) press('.red', 0);
      else tap(X, Y);
    }
  });
  cv.addEventListener('pointermove', (ev) => {
    if (locked()) {
      // Браузер іноді віддає один хибний стрибок миші.
      if (Math.abs(ev.movementX) < 400 && Math.abs(ev.movementY) < 400)
        look(ev.movementX, ev.movementY, 0.0022 * SET.sens);
      return;
    }
    const p = ptrs.get(ev.pointerId);
    if (!p) return;
    const dx = ev.clientX - p.x,
      dy = ev.clientY - p.y;
    p.x = ev.clientX;
    p.y = ev.clientY;
    if (p.grab || p.hold) return;
    look(dx, dy, 0.005 * SET.sens);
  });
  cv.addEventListener('pointerup', pend);
  cv.addEventListener('pointercancel', pend);
  $('#bWalk').onclick = () => setWalk(!walk);
  for (const t of ['keydown', 'keyup'])
    addEventListener(
      t,
      (ev) => {
        if (ev.code === 'Space' && ev.target && ev.target.tagName === 'BUTTON') ev.preventDefault();
      },
      true,
    );
}
