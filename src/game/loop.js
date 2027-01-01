// Головний цикл гри.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { soundTick } from '../audio/scene.js';
import { engSet, snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { hitAt, rc, setRay } from '../core/raycast.js';
import { SET } from '../core/settings.js';
import { ents, hooks, removeEnt } from '../entities/core.js';
import { applyPaint, setFire, setFrozen } from '../entities/modifiers.js';
import { attractors } from '../entities/nature.js';
import { splitSlime } from '../entities/npc.js';
import { joinGlass, shatterEnt } from '../entities/glass.js';
import { popEnt } from '../entities/props.js';
import { boomEnt, iced } from './explosions.js';
import { jetTick } from './jetpack.js';
import { flyThrough, portalsTick } from './portals.js';
import { jumpK, movesOff, movesTick, setAim, thirdIn, thirdOut, touchWall, walkK } from './moves.js';
import { abilityIn, abilityOff, abilityOut, jetFree, tall } from './abilities.js';
import { floorTick, rulesTick } from './sandbox.js';
import { homeAt } from './home.js';
import { tempo } from './tempo.js';
import { walk } from './walk.js';
import { auroraTick } from '../render/aurora.js';
import { scanTick } from '../tools/more-tools.js';
import { overlayTick, photoTick } from '../ui/overlay.js';
import { viewTick } from '../ui/view.js';
import { mission, renderMsHud } from '../missions/missions.js';
import { MP, mpContacts, mpPlayers, mpTick } from '../multiplayer/room.js';
import { LIVE } from '../multiplayer/sync.js';
import { linkVis } from '../physics/links.js';
import { remoteTick } from '../tools/remote.js';
import { world } from '../physics/world.js';
import { applyEnv, cycEnv, skyDome, stars, sunOff } from '../render/environment.js';
import { debrisTick } from '../render/debris.js';
import { lightsTick } from '../render/lights.js';
import { livingTick } from '../render/living.js';
import { frameDue, nextFrame, paceTick } from '../render/pace.js';
import { fx, puff, puffTick, scorches } from '../render/particles.js';
import { portalDraw, portalSights } from '../render/portal-view.js';
import { cam, scene, sun } from '../render/renderer.js';
import { drawFrame } from '../render/screen-fx.js';
import { WX } from '../render/weather.js';
import { holdTick, lz } from '../tools/beams.js';
import { beamG, carry, dropGrab } from '../tools/grab.js';
import { joy, kb, keys, ptrs } from '../ui/input.js';
import { portrait } from '../ui/panels.js';
import { rigDrive } from '../vehicles/rig.js';
import { evts } from '../world/events.js';
import { chunks } from '../world/chunks.js';
import { farCount } from '../world/far.js';
import { forestTick, wildName } from '../world/forest.js';
import { grassTick } from '../world/grass.js';
import { fitView, groundMesh } from '../world/map.js';
import { iceAt, snowAhead, snowAt } from '../world/snow.js';
import { followGround, ground, holdSlope, slope } from '../world/terrain.js';

function contactExtra(c) {
  const m = c.bi.mine || c.bj.mine;
  if (m && !m.dead && m.armT <= 0 && !m.boomT) {
    const o = c.bi.mine ? c.bj : c.bi;
    if ((walk && o === walk.b) || (o.type === 1 && o.mass > 1)) m.boomT = 0.05;
  }
  const cv = c.bi.conv || c.bj.conv;
  if (cv) {
    const o = c.bi.conv ? c.bj : c.bi;
    if (o.type === 1 && !(o.mass === 0)) {
      const d = cv.dir(),
        v = o.velocity;
      v.x += (d.x * 4 - v.x) * 0.15;
      v.z += (d.z * 4 - v.z) * 0.15;
      o.wakeUp();
    }
  }
}

// Приголомшені й приспані живі, які не мають власної перевірки, просто стоять.
const OLD = /^(Собака|Курча|Робот|Пінгвін|Слайм|Турель)/;

function dozing(e, dt) {
  if (e.stun > 0 && !e.beast && !e.hurt) {
    e.stun -= dt;
    return true;
  }
  return SET.calm && OLD.test(e.kind);
}

let fpsT = 0;

let fpsN = 0;

let lookT = 0;

let lavaT = 0;

let slT = 0;

let envT = 0;

let last = performance.now();

let holding = false; // пішки з предметом у хапачі

const fwdV = new THREE.Vector3();

export const rgtV = new THREE.Vector3();

export function frame(now) {
  if (!frameDue(now)) {
    nextFrame(frame);
    return;
  }
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)) || 0.016,
    pace = tempo(),
    pdt = dt * pace;
  last = now;
  fpsT += dt;
  fpsN++;
  if (fpsT >= 0.5) {
    $('#fps').textContent =
      ents.length +
      ' предм.' +
      (MP.on ? ' · онлайн ' + mpPlayers().length : '') +
      (SET.fps ? ' · ' + Math.round(fpsN / fpsT) + ' FPS · чанків ' + Math.max(chunks.size, farCount()) : '');
    fpsT = 0;
    fpsN = 0;
  }
  if (portrait.matches) {
    nextFrame(frame);
    return;
  }
  let jx = joy.tx,
    jy = joy.ty;
  if (kb.KeyW || kb.ArrowUp) jy = 1;
  if (kb.KeyS || kb.ArrowDown) jy = -1;
  if (kb.KeyA || kb.ArrowLeft) jx = -1;
  if (kb.KeyD || kb.ArrowRight) jx = 1;
  if (jy < 0) S.auto = false;
  if (S.auto && walk && !S.ctl && !jy) jy = 1;
  const halt = pace === 0 && walk && !S.ctl; // у паузі пішки не ходимо, лише роздивляємося
  if (halt) jx = jy = 0;
  const kUp = !halt && (keys.tup || kb.Space),
    kDn = !halt && (keys.tdn || kb.ShiftLeft || kb.KeyC);
  joy.x = jx;
  joy.y = jy;
  keys.up = kUp;
  keys.dn = kDn;
  if (!S.ctl && walk) {
    const busy = pdt > 0 && abilityIn(pdt, { jx, jy, up: kUp, dn: kDn });
    const b = walk.b,
      v = b.velocity,
      us = world.gravity.y <= 0 ? 1 : -1,
      ice = walk.iceT > 0,
      wade = 1 - Math.min(0.5, snowAhead(b, 0.45) * 1.1), // у глибокому снігу важче
      spd = walk.frozenT > 0 ? 0 : (kb.ShiftLeft || kb.ShiftRight ? 9 : 5.5) * wade * walkK(),
      tx = (-Math.sin(S.yaw) * jy + Math.cos(S.yaw) * jx) * spd,
      tz = (-Math.cos(S.yaw) * jy - Math.sin(S.yaw) * jx) * spd,
      gr = walk.gT > 0,
      // На втоптаній замерзлій стежці ноги роз'їжджаються.
      glaze = gr && b.position.y - 0.4 - ground(b.position.x, b.position.z) < 0.3 ? iceAt(b.position.x, b.position.z) : 0,
      // Розігнався порталом: у повітрі швидкість майже не гасне.
      ac = walk.slip > 0 ? 0.004 : ice ? 0.018 : gr ? 0.25 - 0.235 * glaze : Math.hypot(v.x, v.z) > Math.max(10, spd * 1.05) ? 0.006 : 0.06;
    const was = v.clone();
    if (!busy) {
      v.x += (tx - v.x) * ac;
      v.z += (tz - v.z) * ac;
    }
    // На схилі йдемо вздовж землі: угору не гальмує, униз не підкидає, на місці не з'їжджаємо.
    if (gr && us > 0 && walk.jcd <= 0 && !busy) {
      const g = ground(b.position.x, b.position.z),
        up = v.x * slope.x + v.z * slope.z;
      if (g > 0 && b.position.y - 0.4 - g < 0.3 && v.y - up < 2) {
        v.y = up;
        if (glaze < 0.5) holdSlope(b, -world.gravity.y, pdt);
      }
    }
    if (walk.gT > 0) walk.gT -= dt;
    if (ice) walk.iceT -= dt;
    if (walk.frozenT > 0) walk.frozenT -= dt;
    walk.jcd -= dt;
    if (kUp && gr && walk.jcd <= 0 && !busy) {
      v.y = 6.5 * us * Math.sqrt(jumpK());
      walk.jcd = 0.35;
      snd('jump', { vol: 0.35 });
      walk.gT = 0;
    }
    if (kUp && performance.now() - (walk.wet || 0) < 200) v.y = Math.min(v.y + 18 * dt, 4);
    if (!busy) jetTick(walk, dt, { up: kUp && jetFree(), down: keys.tdn || kb.KeyC, turbo: kb.ShiftLeft || kb.ShiftRight, us });
    if (pdt && !busy) movesTick(pdt, { jx, jy, up: kUp });
    if (S.grab && walk.gT <= 0) {
      const dv = new THREE.Vector3(v.x - was.x, v.y - was.y, v.z - was.z),
        n = dv.length();
      if (S.grab.via) dv.transformDirection(S.grab.via).multiplyScalar(n);
      carry(dv);
    }
    cam.position.set(b.position.x, b.position.y + 1.25 * us * tall(), b.position.z);
    if (S.eye) cam.position.add(S.eye);
    cam.rotation.set(S.pitch, S.yaw, S.roll);
  } else if (!S.ctl) {
    fwdV.set(-Math.sin(S.yaw) * Math.cos(S.pitch), Math.sin(S.pitch), -Math.cos(S.yaw) * Math.cos(S.pitch));
    rgtV.set(Math.cos(S.yaw), 0, -Math.sin(S.yaw));
    const sp = (kb.ShiftRight ? 18 : 9) * dt,
      from = cam.position.clone();
    cam.position.addScaledVector(fwdV, jy * sp).addScaledVector(rgtV, jx * sp);
    if (!S.grab) cam.position.y += ((kUp ? 1 : 0) - (kDn ? 1 : 0)) * sp;
    cam.position.y = Math.max(ground(cam.position.x, cam.position.z) + snowAt(cam.position.x, cam.position.z) + 0.4, cam.position.y);
    flyThrough(from);
    cam.rotation.set(S.pitch, S.yaw, S.roll);
  }
  if (holding !== !!(walk && S.grab)) {
    document.body.classList.toggle('holding', (holding = !holding));
    keys.far = keys.near = false;
  }
  if (S.grab) {
    const p = ptrs.get(S.grab.id);
    if (!p || S.grab.ent.dead) dropGrab();
    else {
      setRay(p.x, p.y);
      // Пішки ▲▼ керують джетпаком, а відстань міняють коліщатко або кнопки ± на телефоні.
      const far = walk ? keys.far : kUp,
        near = walk ? keys.near : kDn;
      if (far) S.grab.dist = Math.min(45, S.grab.dist + dt * 9);
      if (near) S.grab.dist = Math.max(1.5, S.grab.dist - dt * 9);
      const t = rc.ray.origin.clone().addScaledVector(rc.ray.direction, S.grab.dist).add(S.grab.off),
        b = S.grab.part.body;
      if (S.grab.via) t.applyMatrix4(S.grab.via); // тримаємо крізь портал
      let vx = (t.x - b.position.x) * 12,
        vy = (t.y - b.position.y) * 12,
        vz = (t.z - b.position.z) * 12;
      const m = Math.hypot(vx, vy, vz);
      if (m > 40) {
        vx *= 40 / m;
        vy *= 40 / m;
        vz *= 40 / m;
      }
      // У польоті предмет летить разом із гравцем, а не відстає.
      if (walk && walk.gT <= 0) {
        const go = new THREE.Vector3(walk.b.velocity.x, walk.b.velocity.y, walk.b.velocity.z);
        if (S.grab.via) go.transformDirection(S.grab.via).multiplyScalar(walk.b.velocity.length());
        vx += go.x;
        vy += go.y;
        vz += go.z;
      }
      b.velocity.set(vx, vy, vz);
      b.angularVelocity.scale(0.85, b.angularVelocity);
      b.wakeUp();
      const a = beamG.attributes.position.array;
      rgtV.set(1, 0, 0).applyQuaternion(cam.quaternion);
      const s = cam.position
        .clone()
        .addScaledVector(rgtV, 0.25)
        .add(new THREE.Vector3(0, -0.25, 0))
        .addScaledVector(rc.ray.direction, 0.6);
      a[0] = s.x;
      a[1] = s.y;
      a[2] = s.z;
      const at = new THREE.Vector3(b.position.x, b.position.y, b.position.z);
      if (S.grab.via) at.applyMatrix4(S.grab.via.clone().invert());
      at.toArray(a, 3);
      beamG.attributes.position.needsUpdate = true;
    }
  }
  if (S.hold) {
    const hp = ptrs.get(S.hold.id);
    if (!hp || S.ctl) {
      S.hold = null;
      lz.visible = false;
    } else holdTick(hp, pdt);
  }
  for (let i = iced.length - 1; i >= 0; i--) {
    const q = iced[i];
    q.t -= dt;
    if (q.t <= 0) {
      if (!q.e.dead && q.pt.frozen) setFrozen(q.pt, false);
      iced.splice(i, 1);
    }
  }
  if (!walk || S.ctl) {
    movesOff();
    abilityOff();
  }
  if (pdt) abilityOut(pdt);
  if (mission && pace) {
    mission.t += dt;
    mission.M.tick(mission, dt);
    S.msHudT -= dt;
    if (mission && S.msHudT <= 0) {
      S.msHudT = 0.2;
      renderMsHud();
    }
  }
  for (let i = pace ? evts.length - 1 : -1; i >= 0; i--) {
    const ev = evts[i];
    ev.t -= dt;
    ev.f(pdt);
    if (ev.t <= 0) evts.splice(i, 1);
  }
  attractors.length = 0;
  for (const e of ents.slice()) if (e.tick && !e.dead && (!e.remote || e.live || LIVE.has(e.kind)) && !dozing(e, pdt)) e.tick(pdt);
  if (MP.on) mpTick(dt, pdt);
  if (S.ctl && S.ctl.rig) rigDrive(S.ctl);
  for (const e of ents)
    if (e.thrOn)
      for (const p of e.parts)
        if (p.thr && !p.frozen)
          for (const t of p.thr) {
            const b = p.body,
              wp = b.pointToWorldFrame(t.lp),
              wd = b.vectorToWorldFrame(t.ld),
              k = b.mass * 18 * pdt;
            b.applyImpulse(new CANNON.Vec3(wd.x * k, wd.y * k, wd.z * k), wp);
            b.wakeUp();
            if (Math.random() < 0.6) {
              const o = wp.vsub(wd.scale(0.5));
              puff(o.x, o.y, o.z, 0xffb050, 0.12, 0.2, 0);
            }
          }
  for (const f of hooks) {
    try {
      f(pdt);
    } catch (err) {}
  }
  const wind = SET.wind || 0,
    wa = ((SET.windA || 0) * Math.PI) / 180;
  for (const e of ents) {
    const ng = e.nograv;
    if (!ng && !wind) continue;
    for (const p of e.parts) {
      if (p.frozen || p.mass <= 0) continue;
      const b = p.body;
      if (ng) b.velocity.y -= world.gravity.y * pdt;
      if (wind) {
        const a = wind * (e.balloon ? 1.4 : 0.5 * Math.min(1, 3 / Math.max(p.mass, 0.5))) * pdt * 0.5;
        if (a > 0.002) {
          b.velocity.x += a * Math.cos(wa);
          b.velocity.z += a * Math.sin(wa);
          if (p.mass < 6) b.wakeUp();
        }
      }
    }
  }
  if (pdt) rulesTick(pdt);
  portalsTick(dt);
  if (pdt) world.step(1 / 60, pdt, pace > 1 ? 6 : 3);
  if (pdt) floorTick();
  mpContacts(world.contacts);
  if (walk) {
    const us = world.gravity.y <= 0 ? 1 : -1;
    for (const c of world.contacts) {
      const under = c.bi === walk.b && -c.ni.y * us > 0.5 ? c.bj : c.bj === walk.b && c.ni.y * us > 0.5 ? c.bi : null;
      if (!under) {
        const side = c.bi === walk.b ? 1 : c.bj === walk.b ? -1 : 0;
        if (side && Math.abs(c.ni.y) < 0.5 && (side > 0 ? c.bj : c.bi).collisionResponse !== false) touchWall({ x: -c.ni.x * side, z: -c.ni.z * side });
        continue;
      }
      walk.gT = 0.12;
      walk.on = under;
    }
  }
  for (const e of ents.slice()) {
    if (!(e.fire > 0) || e.dead) continue;
    e.fire -= pdt;
    const pt = e.parts[(Math.random() * e.parts.length) | 0].body.position;
    puff(
      pt.x + (Math.random() - 0.5) * 0.6,
      pt.y + (Math.random() - 0.2) * 0.5,
      pt.z + (Math.random() - 0.5) * 0.6,
      Math.random() < 0.5 ? 0xff7a1a : 0xffcc33,
      0.14 + Math.random() * 0.14,
      0.45,
      1.6,
    );
    if (Math.random() < 0.2) puff(pt.x, pt.y + 0.5, pt.z, 0x444444, 0.25, 1.2, 1.2);
    e.fsp = (e.fsp || 0) - pdt;
    if (e.fsp <= 0 && !SET.nospread) {
      e.fsp = 0.5;
      for (const t of ents.slice()) {
        if (t === e || t.dead || t.fire > 0 || t.burnt) continue;
        if (t.parts[0].body.position.distanceTo(pt) < 2.2 && Math.random() < 0.5) setFire(t);
      }
    }
    if (e.fire <= 0) {
      e.burnt = true;
      if (!e.paint) {
        e.paint = 7;
        applyPaint(e);
      }
    }
  }
  for (const c of world.contacts) {
    contactExtra(c);
    if (
      walk &&
      ((c.bi === walk.b && c.bj.ent && c.bj.ent.slime) || (c.bj === walk.b && c.bi.ent && c.bi.ent.slime))
    ) {
      const sb = c.bi === walk.b ? c.bj : c.bi,
        dx = walk.b.position.x - sb.position.x,
        dz = walk.b.position.z - sb.position.z,
        d = Math.hypot(dx, dz) || 1;
      walk.b.velocity.x += (dx / d) * 5;
      walk.b.velocity.z += (dz / d) * 5;
      walk.b.velocity.y += 2;
      if (performance.now() - slT > 1200) {
        slT = performance.now();
        toast('Слайм штовхнув тебе!');
      }
    }
    if (c.bi.lava || c.bj.lava) {
      const o = c.bi.lava ? c.bj : c.bi;
      if (walk && o === walk.b) {
        const us = world.gravity.y <= 0 ? 1 : -1;
        o.velocity.y = 7 * us;
        if (performance.now() - lavaT > 1500) {
          lavaT = performance.now();
          toast('Гаряче!');
        }
      } else if (o.ent && !o.ent.fire && !o.ent.burnt) setFire(o.ent);
    }
    if (c.bi.tramp && c.bj.type === 1 && c.ni.y > 0.5) c.bj.velocity.y = Math.max(c.bj.velocity.y, 13);
    if (c.bj.tramp && c.bi.type === 1 && -c.ni.y > 0.5) c.bi.velocity.y = Math.max(c.bi.velocity.y, 13);
  }
  for (const c of world.contacts) {
    if (c.bi.ice || c.bj.ice) {
      const o = c.bi.ice ? c.bj : c.bi;
      if (walk && o === walk.b) walk.iceT = 0.2;
      else if (o.ent) o.ent.iceT = 0.2;
    }
    if (c.bi.isCar && -c.ni.y > 0.5) c.bi.isCar.gT = 0.15;
    if (c.bj.isCar && c.ni.y > 0.5) c.bj.isCar.gT = 0.15;
  }
  for (const e of ents.slice()) {
    if (e.dead) continue;
    if (e.remote) {
      e.boom = e.pop = e.shatter = e.split = e.gone = false;
      e.boomT = 0;
      continue;
    }
    if (e.gone) {
      removeEnt(e);
      continue;
    }
    if (e.boomT) {
      e.boomT -= pdt;
      if (e.boomT <= 0) e.boom = true;
    }
    if (e.boom) {
      boomEnt(e);
      continue;
    }
    if (e.pop) {
      popEnt(e);
      continue;
    }
    if (e.shatter) {
      shatterEnt(e);
      continue;
    }
    if (e.split) {
      splitSlime(e);
      continue;
    }
    const yy = e.parts[0].body.position.y;
    if (yy < -40 || yy > 250) removeEnt(e);
  }
  if (walk && (walk.b.position.y < -40 || walk.b.position.y > 250)) {
    walk.b.position.set(...homeAt());
    walk.b.velocity.set(0, 0, 0);
  }
  for (const e of ents)
    for (const p of e.parts) {
      p.mesh.position.copy(p.body.position);
      p.mesh.quaternion.copy(p.body.quaternion);
    }
  joinGlass();
  soundTick(dt);
  puffTick(dt, attractors);
  debrisTick();
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.t += dt;
    const k = f.t / 0.45;
    if (k >= 1) {
      scene.remove(f.m, f.L);
      f.m.geometry.dispose();
      f.m.material.dispose();
      fx.splice(i, 1);
      continue;
    }
    f.m.scale.setScalar(0.3 + f.r * 0.55 * Math.sqrt(k));
    f.m.material.opacity = 1 - k;
    f.L.intensity = 4 * (1 - k);
  }
  linkVis();
  remoteTick(dt);
  if (S.ctl) {
    const b = S.ctl.parts[0].body;
    if (S.ctl.engF) {
      const ef = S.ctl.engF();
      engSet(ef[0], ef[1]);
    }
    if (S.ctl.getYaw && !ptrs.size && !S.ctl.keepLook && now - S.lookT > 1500) S.ctl.look *= 0.96;
    const cy = (S.ctl.getYaw ? S.ctl.getYaw() : S.ctl.yaw) + (S.ctl.look || 0),
      s = Math.sin(cy),
      c = Math.cos(cy),
      D = S.ctl.camDist || 4.5,
      H = S.ctl.camH || 1.4,
      pp = new THREE.Vector3(b.position.x, b.position.y, b.position.z);
    const want = pp
      .clone()
      .add(
        new THREE.Vector3(
          s * D * Math.cos(S.dpitch),
          H - Math.sin(S.dpitch) * D * 0.9,
          c * D * Math.cos(S.dpitch),
        ),
      );
    want.y = Math.max(ground(want.x, want.z) + snowAt(want.x, want.z) + 0.4, want.y);
    cam.position.lerp(want, Math.min(1, dt * 8));
    cam.position.y = Math.max(ground(cam.position.x, cam.position.z) + snowAt(cam.position.x, cam.position.z) + 0.3, cam.position.y);
    cam.lookAt(pp.x - s * 3, pp.y + 0.5 + Math.sin(S.dpitch) * 3, pp.z - c * 3);
    $('#mode').textContent = S.ctl.modeText
      ? S.ctl.modeText()
      : S.ctl.getYaw
        ? 'Машина · ' + Math.round(Math.hypot(b.velocity.x, b.velocity.z) * 3.6) + ' км/год'
        : 'Дрон · висота ' + Math.max(0, b.position.y - ground(b.position.x, b.position.z)).toFixed(1) + ' м';
  }
  for (let i = scorches.length - 1; i >= 0; i--) {
    const q = scorches[i];
    q.t += dt;
    if (q.t > 20) {
      q.m.material.opacity = 0.55 * Math.max(0, 1 - (q.t - 20) / 5);
      if (q.t > 25) {
        scene.remove(q.m);
        q.m.material.dispose();
        if (q.m.geometry.userData.own) q.m.geometry.dispose();
        scorches.splice(i, 1);
      }
    }
  }
  if (WX.visible) {
    const a = WX.geometry.attributes.position.array,
      sn = SET.weather === 2,
      sp = sn ? 2.2 : 22,
      wd = (SET.wind || 0) * (sn ? 0.6 : 0.3);
    // Сніг падає нерівно: сніжинки різні за швидкістю, а пориви то густішають, то стихають.
    const tm = now / 1000;
    for (let i = 0; i < a.length; i += 3) {
      const own = sn ? 0.55 + ((i * 0.618) % 1) * 1.1 : 1,
        gust = sn ? 1 + 0.6 * Math.sin(tm * 0.7 + a[i + 2] * 0.25 + a[i] * 0.12) : 1;
      a[i + 1] -= sp * own * gust * dt;
      a[i + 2] += wd * Math.sin(wa) * gust * dt;
      a[i] += wd * Math.cos(wa) * gust * dt + (sn ? Math.sin((a[i + 1] + i) * 0.7) * 0.7 * dt : 0);
      if (sn) {
        a[i + 2] += Math.cos((a[i + 1] - i) * 0.6) * 0.6 * dt;
      }
      if (a[i + 2] > 20) a[i + 2] -= 40;
      else if (a[i + 2] < -20) a[i + 2] += 40;
      if (a[i + 1] < -12) a[i + 1] += 24;
      if (a[i] > 20) a[i] -= 40;
      else if (a[i] < -20) a[i] += 40;
    }
    WX.geometry.attributes.position.needsUpdate = true;
    WX.position.copy(cam.position);
  }
  lookT -= dt;
  if (lookT <= 0) {
    lookT = 0.15;
    let t = '';
    if (!S.ctl) {
      const h = hitAt(innerWidth / 2, innerHeight / 2);
      setAim(h.distance);
      if (h.ent && h.distance < 40)
        t = h.ent.kind + (h.ent.fire > 0 ? ' · горить' : '') + (h.ent.nograv ? ' · невагомий' : '') + (h.ent.info && h.ent.info() ? ' · ' + h.ent.info() : '');
      else if (h.wild != null && h.distance < 40) t = wildName(h.wild);
    }
    const el = $('#look');
    if (el.textContent !== t) el.textContent = t;
  }
  if (S.shake > 0.002) {
    const k = S.shake * ((SET.shakeP ?? 100) / 100);
    cam.position.x += (Math.random() - 0.5) * k;
    cam.position.y += (Math.random() - 0.5) * k;
    S.shake *= 0.88;
  }
  const side = thirdIn(dt);
  const cx = Math.round(cam.position.x / 8) * 8,
    cz = Math.round(cam.position.z / 8) * 8,
    cy = Math.round(ground(cx, cz));
  sun.position.set(cx + sunOff[0], cy + sunOff[1], cz + sunOff[2]);
  sun.target.position.set(cx, cy, cz);
  fitView();
  followGround(groundMesh, cam.position);
  skyDome.position.copy(cam.position);
  stars.position.copy(cam.position);
  stars.scale.setScalar(cam.far / 400); // зорі завжди за найдальшим пагорбом
  if (SET.tod === 4) {
    S.cycT = (S.cycT + dt / (60 * (SET.dayLen || 4))) % 1;
    envT -= dt;
    if (envT <= 0) {
      envT = 0.25;
      applyEnv(cycEnv(S.cycT));
    }
  }
  auroraTick(dt);
  viewTick(dt);
  overlayTick(dt);
  scanTick(dt);
  portalSights();
  forestTick(pdt);
  grassTick(pdt);
  livingTick();
  lightsTick();
  paceTick();
  portalDraw();
  drawFrame();
  photoTick();
  if (side) thirdOut();
  nextFrame(frame);
}
