// Полярне сяйво: завіси світла вночі в ясну погоду.
import * as THREE from 'three';
import { SET } from '../core/settings.js';
import { curEnv } from './environment.js';
import { cam, scene } from './renderer.js';

export const auroraOn = () => SET.aurora !== false;

const u = { uT: { value: 0 }, uA: { value: 0 } };

function band(r, h, y, seed) {
  const g = new THREE.CylinderGeometry(r, r, h, 160, 1, true, 0.2 + seed, 3.6),
    a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const w = Math.atan2(a.getZ(i), a.getX(i)),
      k = 1 + 0.12 * Math.sin(w * 5 + seed * 3) + 0.05 * Math.sin(w * 13 + seed);
    a.setXYZ(i, a.getX(i) * k, a.getY(i) + y, a.getZ(i) * k);
  }
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { ...u, uS: { value: seed } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:
        'uniform float uT;uniform float uA;uniform float uS;varying vec2 vU;void main(){float x=vU.x*40.0+uS*7.0;float r=0.5+0.5*sin(x*1.7+uT*0.5+3.0*sin(x*0.23+uT*0.11));r*=0.55+0.45*sin(x*4.3-uT*0.9+2.0*sin(x*0.7));float w=0.5+0.5*sin(vU.x*9.0+uT*0.13+uS);float y=vU.y;float f=smoothstep(0.0,0.1,y)*pow(1.0-y,1.7);f*=smoothstep(0.0,0.12,vU.x)*smoothstep(1.0,0.88,vU.x);vec3 c=mix(vec3(0.15,1.0,0.5),vec3(0.55,0.25,1.0),smoothstep(0.15,0.8,y));gl_FragColor=vec4(c*(0.35+0.65*max(r,0.0))*w*f*uA,1.0);}',
    }),
  );
  m.renderOrder = -8;
  m.frustumCulled = false;
  return m;
}

const g = new THREE.Group();
g.add(band(250, 95, 105, 0), band(235, 70, 125, 2.4));
g.visible = false;
scene.add(g);

export function auroraTick(dt) {
  const to = auroraOn() && !SET.weather && curEnv.st > 0.6 ? 0.85 : 0;
  u.uA.value += (to - u.uA.value) * Math.min(1, dt * (to ? 0.8 : 3));
  g.visible = u.uA.value > 0.01;
  if (!g.visible) return;
  u.uT.value += dt;
  g.position.copy(cam.position);
  g.scale.setScalar(cam.far / 400);
}
