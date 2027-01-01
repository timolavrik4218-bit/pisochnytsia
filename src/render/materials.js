// Спільні матеріали.
import './legacy-look.js'; // спершу кольори, тоді все, що їх має
import * as THREE from 'three';
import { NM, RM, TX } from './textures.js';

export const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0 }, o));

export const FROST = 0x1c4a80; // відтінок замороженого предмета

// Прозорість самого кадру нікому не потрібна, тож нею позначаємо воду й лід: так світлові шейдери бачать, де малювати відбиття.
// Позначка — число понад 1: буфер світлових шейдерів його тримає, а на самому екрані лишається 1.
export const mirror = (m) =>
  Object.assign(m, { blending: THREE.CustomBlending, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });

// Кольорове скло.
const tint = (color, opacity = 0.5) => std({ color, transparent: true, opacity, roughness: 0.05, metalness: 0.2 });

export const MT = {
  crate: std({ map: TX.crate }),
  plank: std({ map: TX.plank }),
  concrete: std({ map: TX.concrete, roughness: 0.95 }),
  brick: std({ map: TX.brick, roughness: 0.95 }),
  metal: std({ map: TX.metal, roughness: 0.5, metalness: 0.5 }),
  barrel: std({ map: TX.barrel, roughness: 0.55, metalness: 0.35 }),
  xbarrel: std({ map: TX.xbarrel, roughness: 0.55, metalness: 0.35 }),
  cap: std({ map: TX.cap, roughness: 0.5, metalness: 0.5 }),
  rocket: std({ map: TX.rocket, roughness: 0.4, metalness: 0.2 }),
  red: std({ color: 0xc8322b, roughness: 0.4, metalness: 0.3 }),
  carbon: std({ map: TX.carbon, roughness: 0.45, metalness: 0.3 }),
  orange: std({ color: 0xff7a1a, roughness: 0.35, metalness: 0.6 }),
  prop: std({ color: 0xd4d9de, transparent: true, opacity: 0.6, roughness: 0.3 }),
  iron: std({ map: TX.iron, roughness: 0.45, metalness: 0.6 }),
  ball: std({ map: TX.ball, roughness: 0.35 }),
  shirt: std({ map: TX.shirt }),
  jeans: std({ map: TX.jeans }),
  skin: std({ map: TX.skin, roughness: 0.7 }),
  face: std({ map: TX.face, roughness: 0.7 }),
  hair: std({ map: TX.hair }),
  paint: std({ map: TX.paint, roughness: 0.3, metalness: 0.45 }),
  glass: std({ color: 0x1b2633, roughness: 0.1, metalness: 0.8 }),
  tire: std({ map: TX.tire, roughness: 0.9 }),
  lamp: new THREE.MeshBasicMaterial({ color: 0xfff3c4 }),
  tail: new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
  brick1: std({ map: TX.brick1, roughness: 0.95 }),
  net: std({ map: TX.net, roughness: 0.8 }),
  pin: std({ map: TX.pin, roughness: 0.3 }),
  bball: std({ color: 0x1d3b8f, roughness: 0.15, metalness: 0.3 }),
  dyn: std({ map: TX.dyn, roughness: 0.6 }),
  tape: std({ color: 0x2a2a2a, roughness: 0.9 }),
  glassRed: tint(0xd8061a, 0.62),
  glassOrange: tint(0xff7a10, 0.55),
  glassYellow: tint(0xffd02a),
  glassGreen: tint(0x20c456),
  glassBlue: tint(0x2468ff),
  glassPurple: tint(0x9a3cf0),
  glassPink: tint(0xff6ab8),
  glassDark: tint(0x10151b, 0.78),
  glassFrost: std({ color: 0xb9c8cf, transparent: true, opacity: 0.92, roughness: 0.95 }),
  glassArt: std({ map: TX.vitrage, transparent: true, opacity: 0.8, roughness: 0.15, metalness: 0.1 }),
  glassTemper: tint(0x9fe6dc, 0.3),
  glassArmor: tint(0x6fa896, 0.42),
  glassHard: tint(0xc9b8ff, 0.38),
  glassGlow: new THREE.MeshBasicMaterial({ color: 0x5fe0ff, transparent: true, opacity: 0.8 }),
  crack: new THREE.MeshBasicMaterial({ map: TX.vitrage, transparent: true, depthWrite: false }),
  glass2: std({ color: 0xaee3ff, transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.2 }),
  nuke: std({ map: TX.nuke, roughness: 0.6, metalness: 0.3 }),
  olive: std({ color: 0x4b5320, roughness: 0.6 }),
  water: mirror(std({ color: 0x2f8fd8, transparent: true, opacity: 0.5, roughness: 0.1, metalness: 0.1 })),
  lava: new THREE.MeshBasicMaterial({ map: TX.lava }),
  target: std({ map: TX.target, roughness: 0.6 }),
  white: std({ color: 0xf4f4f0, roughness: 0.7 }),
  orange2: std({ color: 0xf39c12, roughness: 0.6 }),
  cyan: new THREE.MeshBasicMaterial({ color: 0x5ad1ff }),
  purple: std({ color: 0x3a1450, emissive: 0x8a2be2, emissiveIntensity: 0.6, roughness: 0.3 }),
  hazard: std({ color: 0xf4c430, roughness: 0.6 }),
  magnet: std({ color: 0xd22a2a, roughness: 0.35, metalness: 0.4 }),
  black: new THREE.MeshBasicMaterial({ color: 0x000000 }),
  hole: new THREE.MeshBasicMaterial({
    color: 0xb05be0,
    transparent: true,
    opacity: 0.7,
    side: THREE.DoubleSide,
  }),
};

Object.assign(MT, {
  camo: std({ map: TX.camo, roughness: 0.8 }),
  tread: std({ map: TX.tire, roughness: 0.9 }),
  woodb: std({ map: TX.woodb }),
  slime: std({ color: 0x6be35a, transparent: true, opacity: 0.78, roughness: 0.2 }),
  slimeCore: std({ color: 0x2f8f2a, roughness: 0.5 }),
  iceg: std({ color: 0x8fd8ff, roughness: 0.2, metalness: 0.3 }),
  paint2: std({ color: 0xf2f2ee, roughness: 0.35, metalness: 0.3 }),
  basalt: std({ map: TX.basalt, roughness: 0.9 }),
  cluster: std({ color: 0x3a3f2a, roughness: 0.5, metalness: 0.4 }),
  bomblet: std({ color: 0xf4c430, roughness: 0.5 }),
});

Object.assign(MT, {
  heli: std({ color: 0x2a5d9f, roughness: 0.35, metalness: 0.4 }),
  belt: std({ map: TX.belt, roughness: 0.8 }),
  net: std({ map: TX.goalnet, transparent: true, side: THREE.DoubleSide, roughness: 0.8, depthWrite: false }),
  post: std({ color: 0xf4f4f0, roughness: 0.4 }),
  fur: std({ color: 0x9a6a3a, roughness: 0.9 }),
  furD: std({ color: 0x5a3a1e, roughness: 0.9 }),
  gzone: new THREE.MeshBasicMaterial({
    color: 0xb05be0,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
});

for (const k of ['crate', 'plank', 'concrete', 'brick', 'brick1', 'metal', 'woodb']) {
  if (NM[k]) MT[k].normalMap = NM[k];
  if (RM[k]) {
    MT[k].roughnessMap = RM[k];
    MT[k].roughness = 1;
  }
}
