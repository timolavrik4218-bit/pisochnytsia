// Плагін «НЛО»: літаюча тарілка кружляє над мапою й затягує предмети променем.
// Інвентар → НЛО (з'явиться над місцем, куди торкнешся). Інструмент «Виклик НЛО» кличе його туди, куди торкнешся.
// «Дія» на НЛО вмикає або вимикає промінь.
const {THREE, CANNON} = api;

function ufoMesh() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({color: 0xb8c2cc, metalness: 0.8, roughness: 0.25});
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 0.35, 32), metal));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.9, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({color: 0x7fe3ff, transparent: true, opacity: 0.6, roughness: 0.05}));
  dome.position.y = 0.15;
  g.add(dome);
  const lights = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({color: 0xffee55}));
    l.position.set(Math.cos(a) * 1.9, -0.05, Math.sin(a) * 1.9);
    g.add(l);
    lights.push(l);
  }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2.2, 10, 24, 1, true),
    new THREE.MeshBasicMaterial({color: 0x8cff9a, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false}));
  beam.position.y = -5.2;
  beam.raycast = () => {};   // промінь не заважає торкатися предметів
  g.add(beam);
  return {g, lights, beam};
}

function makeUfo(p) {
  const {g, lights, beam} = ufoMesh();
  const body = new CANNON.Body({mass: 0});
  body.type = CANNON.Body.KINEMATIC;
  body.addShape(new CANNON.Box(new CANNON.Vec3(2, 0.2, 2)));
  const h = p.y + 9;
  body.position.set(p.x, h, p.z);
  const e = api.custom('НЛО', g, body);
  beam.castShadow = false;
  e.on = true;
  e.cx = p.x; e.cz = p.z;
  let t = 0;
  e.use = () => { e.on = !e.on; api.toast(e.on ? 'НЛО вмикає промінь' : 'НЛО вимкнуло промінь'); };
  e.tick = dt => {
    t += dt;
    const tx = e.cx + Math.cos(t * 0.35) * 7, tz = e.cz + Math.sin(t * 0.35) * 7;
    body.velocity.set((tx - body.position.x) * 1.5, (h - body.position.y) * 2, (tz - body.position.z) * 1.5);
    body.angularVelocity.set(0, 1.2, 0);
    lights.forEach((l, i) => l.material.color.setHex(((t * 8 | 0) + i) % 2 ? 0xffee55 : 0xff5533));
    beam.visible = e.on;
    if (!e.on) return;
    const lift = 14 - api.world.gravity.y;
    for (const o of api.entities()) {
      if (o === e || o.kind === 'НЛО') continue;
      for (const pt of o.parts) {
        if (pt.frozen || pt.mass <= 0) continue;
        const q = pt.body.position;
        const dx = body.position.x - q.x, dy = body.position.y - q.y, dz = body.position.z - q.z;
        if (dy < 0.4 || dy > 11) continue;
        if (Math.hypot(dx, dz) > 0.9 + (1 - dy / 10.5) * 1.6) continue;
        pt.body.velocity.x += dx * 6 * dt;
        pt.body.velocity.z += dz * 6 * dt;
        pt.body.velocity.y += lift * dt;
        pt.body.wakeUp();
        if (dy < 1.1) { api.remove(o); api.toast('НЛО викрало: ' + o.kind); break; }
      }
    }
  };
  return e;
}

api.addEntity('НЛО', p => makeUfo(p), 0x7fe3ff, () => ufoMesh().g);
api.addTool('Виклик НЛО', hit => {
  if (!hit) return;
  const u = api.entities().find(o => o.kind === 'НЛО');
  if (u) { u.cx = hit.point.x; u.cz = hit.point.z; api.toast('НЛО летить сюди'); }
  else makeUfo(hit.point);
}, 'Виклик НЛО: торкнись землі, і тарілка прилетить туди.');
api.toast('Плагін «НЛО» увімкнено. Шукай НЛО в інвентарі.');