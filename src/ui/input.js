// Джойстик, клавіатура, дотики.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { audioInit } from '../audio/audio.js';
import { $ } from '../core/dom.js';
import { hitAt } from '../core/raycast.js';
import { SET } from '../core/settings.js';
import { setFrozen } from '../entities/modifiers.js';
import { setWalk, walk } from '../game/walk.js';
import { mpClaim } from '../multiplayer/room.js';
import { cv } from '../render/renderer.js';
import { lz } from '../tools/beams.js';
import { beam, dropGrab } from '../tools/grab.js';
import { tap } from '../tools/tap.js';
import { curTool, selectSlot } from './hotbar.js';
import { closeSheets } from './panels.js';

export const joy = { x: 0, y: 0, id: null };

export const keys = { up: false, dn: false };

export const kb = {};

const jb = $('#joy');

const jk = $('#knob');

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
  joy.x = dx / m;
  joy.y = -dy / m;
  jk.style.transform = `translate(${dx}px,${dy}px)`;
}

const jend = (ev) => {
  if (ev.pointerId === joy.id) {
    joy.id = null;
    joy.x = joy.y = 0;
    jk.style.transform = '';
  }
};

export const ptrs = new Map();

const pend = (ev) => {
  const p = ptrs.get(ev.pointerId);
  if (!p) return;
  ptrs.delete(ev.pointerId);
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

export function init() {
  jb.addEventListener('pointerdown', (ev) => {
    audioInit();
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
    ['#bUp', 'up'],
    ['#bDn', 'dn'],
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
    if (ev.target.closest && ev.target.closest('textarea,input')) return;
    kb[ev.code] = true;
    const m = /^Digit([1-9])$/.exec(ev.code);
    if (m && !S.ctl) selectSlot(+m[1] - 1);
    if (ev.code === 'KeyE') $('#bInv').click();
  });
  addEventListener('keyup', (ev) => {
    kb[ev.code] = false;
  });
  cv.addEventListener('pointerdown', (ev) => {
    audioInit();
    closeSheets();
    try {
      cv.setPointerCapture(ev.pointerId);
    } catch (e) {}
    const p = {
      x: ev.clientX,
      y: ev.clientY,
      sx: ev.clientX,
      sy: ev.clientY,
      t: performance.now(),
      grab: false,
    };
    ptrs.set(ev.pointerId, p);
    if (!S.ctl && curTool() === 'grab' && !S.grab) {
      const h = hitAt(ev.clientX, ev.clientY);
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
          beam.visible = true;
        }
      }
    }
    if (!S.ctl && (curTool() === 'laser' || curTool() === 'water') && !S.hold) {
      S.hold = { id: ev.pointerId, tool: curTool() };
      p.hold = true;
    }
  });
  cv.addEventListener('pointermove', (ev) => {
    const p = ptrs.get(ev.pointerId);
    if (!p) return;
    const dx = ev.clientX - p.x,
      dy = ev.clientY - p.y;
    p.x = ev.clientX;
    p.y = ev.clientY;
    if (p.grab || p.hold) return;
    const k = SET.sens;
    if (S.ctl) {
      if (S.ctl.getYaw) S.ctl.look -= dx * 0.006 * k;
      else S.ctl.yaw -= dx * 0.006 * k;
      S.dpitch = Math.max(-1.1, Math.min(0.5, S.dpitch - dy * 0.004 * k));
    } else {
      S.yaw -= dx * 0.005 * k;
      S.pitch = Math.max(-1.5, Math.min(1.5, S.pitch - dy * 0.005 * k));
    }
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
  addEventListener('keydown', (ev) => {
    if (ev.code === 'KeyF' && !(ev.target.closest && ev.target.closest('textarea,input'))) setWalk(!walk);
  });
}
