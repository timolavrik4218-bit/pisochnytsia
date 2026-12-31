// Небо, зорі, туман, час доби та цикл дня й ночі.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { $ } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { ents } from '../entities/core.js';
import { hemi, scene, sun, uHaze } from './renderer.js';
import { TX } from './textures.js';
import { renderTOD } from '../ui/menu.js';
import { lampLights } from '../world/map.js';

scene.background = TX.sky;

scene.fog = new THREE.Fog(0xcfe4f4, 70, 190);

export const stars = (() => {
  const n = 600,
    a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = Math.random() * Math.PI * 2,
      v = Math.random() * 0.45 + 0.05,
      r = 260;
    a[i * 3] = Math.cos(u) * Math.cos(v) * r;
    a[i * 3 + 1] = Math.sin(v) * r;
    a[i * 3 + 2] = Math.sin(u) * Math.cos(v) * r;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const pt = new THREE.Points(
    g,
    new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false }),
  );
  pt.visible = false;
  scene.add(pt);
  return pt;
})();

export const TOD = [
  {
    n: 'День',
    top: 0x3f7fc4,
    hor: 0xcfe4f4,
    bot: 0xa9b3bc,
    fog: 0xcfe4f4,
    hs: 0xdcecff,
    hg: 0x6b5a48,
    hi: 0.95,
    sc: 0xfff3e0,
    si: 1.35,
    so: [25, 50, 18],
    dc: 0xfff4d6,
    ds: 0.0007,
    st: 0,
    lamp: 0,
    car: 0,
  },
  {
    n: 'Захід сонця',
    top: 0x2b3a6b,
    hor: 0xf29a52,
    bot: 0x6a5050,
    fog: 0xe0a888,
    hs: 0xffc9a3,
    hg: 0x4a3a3a,
    hi: 0.7,
    sc: 0xffa35c,
    si: 1.15,
    so: [45, 9, 10],
    dc: 0xffb060,
    ds: 0.0011,
    st: 0.15,
    lamp: 0.7,
    car: 1,
  },
  {
    n: 'Ніч',
    top: 0x02040b,
    hor: 0x1c2a44,
    bot: 0x080c18,
    fog: 0x0d1626,
    hs: 0x6a7fb0,
    hg: 0x202020,
    hi: 0.3,
    sc: 0x9fb4ff,
    si: 0.25,
    so: [-20, 40, -10],
    dc: 0xdfe6ff,
    ds: 0.0005,
    st: 1,
    lamp: 2,
    car: 2.6,
  },
  {
    n: 'Світанок',
    top: 0x4a5a8a,
    hor: 0xf7c6a0,
    bot: 0x7a6a7a,
    fog: 0xe8c3b0,
    hs: 0xffd9c0,
    hg: 0x504040,
    hi: 0.65,
    sc: 0xffc08a,
    si: 1.0,
    so: [-45, 9, -10],
    dc: 0xffc890,
    ds: 0.0011,
    st: 0.25,
    lamp: 0.5,
    car: 0.6,
  },
];

const CYC = [
  [0, 0],
  [0.3, 0],
  [0.4, 1],
  [0.5, 2],
  [0.8, 2],
  [0.9, 3],
  [1, 0],
];

export let sunOff = [25, 50, 18];

export let curEnv = TOD[0];

const skyU = {
  uHaze,
  uFog: { value: scene.fog.color },
  uTop: { value: new THREE.Color() },
  uHor: { value: new THREE.Color() },
  uBot: { value: new THREE.Color() },
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uSunC: { value: new THREE.Color() },
  uSz: { value: 0.0007 },
};

export const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(300, 32, 16),
  new THREE.ShaderMaterial({
    uniforms: skyU,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader:
      'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:
      'uniform float uHaze;uniform vec3 uFog;uniform vec3 uTop;uniform vec3 uHor;uniform vec3 uBot;uniform vec3 uSunC;uniform vec3 uSun;uniform float uSz;varying vec3 vD;void main(){vec3 d=normalize(vD);float h=d.y;vec3 c=h>0.0?mix(uHor,uTop,pow(min(1.0,h*1.6),0.6)):mix(uHor,uBot,min(1.0,-h*4.0));float s=max(0.0,dot(d,uSun));c+=uSunC*(smoothstep(1.0-uSz,1.0-uSz*0.5,s)+pow(s,400.0)*0.5+pow(s,14.0)*0.12);gl_FragColor=vec4(mix(c,uFog,uHaze),1.0);}',
  }),
);

skyDome.renderOrder = -10;

skyDome.frustumCulled = false;

scene.add(skyDome);

scene.background = null;

stars.material.transparent = true;

stars.material.depthWrite = false;

stars.renderOrder = -9;

stars.frustumCulled = false;

const _c1 = new THREE.Color();

const _c2 = new THREE.Color();

function envMix(a, b, k) {
  const o = {};
  for (const key of ['top', 'hor', 'bot', 'fog', 'hs', 'hg', 'sc', 'dc'])
    o[key] = _c1.setHex(a[key]).lerp(_c2.setHex(b[key]), k).getHex();
  for (const key of ['hi', 'si', 'ds', 'st', 'lamp', 'car']) o[key] = a[key] + (b[key] - a[key]) * k;
  o.so = [0, 1, 2].map((i) => a.so[i] + (b.so[i] - a.so[i]) * k);
  return o;
}

export function cycEnv(ph) {
  for (let i = 0; i < CYC.length - 1; i++) {
    const [a, ia] = CYC[i],
      [b, ib] = CYC[i + 1];
    if (ph >= a && ph <= b) return envMix(TOD[ia], TOD[ib], b > a ? (ph - a) / (b - a) : 0);
  }
  return TOD[0];
}

// Свій колір неба: [зеніт, обрій, скільки домішати].
const SKY = [null, [0x7a0f14, 0xff6a4a, 0.8], [0x0e5a3a, 0x9affb0, 0.75], [0x3a1470, 0xe08aff, 0.8], [0xa86a14, 0xffe08a, 0.75], [0x000000, 0x101014, 0.95]];

export function applyEnv(t) {
  const T = SKY[SET.tint];
  if (T) {
    const mix = (a, b) => _c1.setHex(a).lerp(_c2.setHex(b), T[2]).getHex(),
      dim = 0.35 + (t.si > 0.5 ? 0.65 : 0);
    const top = _c1.setHex(T[0]).multiplyScalar(dim).getHex(),
      hor = _c1.setHex(T[1]).multiplyScalar(dim).getHex();
    t = { ...t, top: mix(t.top, top), hor: mix(t.hor, hor), fog: mix(t.fog, hor), st: SET.tint === 5 ? 1 : t.st };
  }
  scene.fog.color.setHex(t.fog);
  hemi.color.setHex(t.hs);
  hemi.groundColor.setHex(t.hg);
  hemi.intensity = t.hi;
  sun.color.setHex(t.sc);
  sun.intensity = t.si;
  sunOff = t.so;
  skyU.uTop.value.setHex(t.top);
  skyU.uHor.value.setHex(t.hor);
  skyU.uBot.value.setHex(t.bot);
  skyU.uSunC.value.setHex(t.dc);
  skyU.uSz.value = t.ds;
  skyU.uSun.value.set(t.so[0], t.so[1], t.so[2]).normalize();
  stars.material.opacity = t.st;
  stars.visible = t.st > 0.02;
  for (const l of lampLights) {
    l.L.intensity = t.lamp;
    l.bulb.material.color.setHex(t.lamp > 0.3 ? 0xfff1c8 : 0x777766);
  }
  for (const e of ents) if (e.lamp) e.lamp.intensity = t.car;
  curEnv = t;
}

export function setTOD(i) {
  SET.tod = i;
  saveSet();
  applyEnv(i < 4 ? TOD[i] : cycEnv(S.cycT));
  if ($('#menuSheet').classList.contains('on')) renderTOD();
}
