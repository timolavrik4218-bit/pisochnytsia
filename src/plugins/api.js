// API, доступне плагінам.
import { snd, volume } from '../audio/audio.js';
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { $, toast } from '../core/dom.js';
import { SP } from '../entities/catalog.js';
import { V, addPart, ballEnt, boxEnt, ents, hooks, mkEnt, removeEnt } from '../entities/core.js';
import { explode } from '../game/explosions.js';
import { mpClaim } from '../multiplayer/room.js';
import { world } from '../physics/world.js';
import { MT, std } from '../render/materials.js';
import { cam, scene } from '../render/renderer.js';
import { TX } from '../render/textures.js';
import { TOOLS } from '../tools/catalog.js';
import { renderHot, renderInv } from '../ui/hotbar.js';
import { makeIcons } from '../ui/icons.js';
import { ground } from '../world/terrain.js';

const matFor = (o) => (o.tex && MT[o.tex] ? MT[o.tex] : std({ color: o.color ?? 0x999999 }));

export const api = {
  THREE,
  CANNON,
  scene,
  world,
  camera: cam,
  toast,
  textures: TX,
  materials: MT,
  box: (o) => boxEnt(o.name || 'Предмет', o.size || [1, 1, 1], o.pos, matFor(o), o.mass ?? 10),
  ball: (o) => ballEnt(o.name || 'Куля', o.r || 0.5, o.pos, matFor(o), o.mass ?? 5, !!o.bouncy),
  custom: (kind, obj, body) => {
    const e = mkEnt(kind);
    addPart(e, obj, body);
    return e;
  },
  volume, // гучність із меню, 0…1
  sound: (name, p, vol) => snd(name, { at: p, vol: vol ?? 1 }), // звук гри: назви в src/audio/bank.js
  explode: (p, power) => explode(V(p), power),
  remove: removeEnt,
  claim: (e, soft) => mpClaim(e, soft), // у кімнаті: забрати предмет собі
  entities: () => ents.slice(),
  addEntity: (name, make, color, vis) => {
    const d = { id: 'pl_' + name, name, make, col: color ?? 0x8e44ad, vis };
    SP.push(d);
    if (vis) makeIcons([d]);
    renderHot();
    if ($('#invSheet').classList.contains('on')) renderInv();
  },
  addTool: (name, onTap, hint) => {
    TOOLS.push({ id: 'plt_' + name, name, onTap, hint: hint || name + ': інструмент з плагіна' });
    renderHot();
  },
  groundY: (x, z) => ground(x, z), // висота землі в точці
  onTick: (f) => hooks.push(f),
};
