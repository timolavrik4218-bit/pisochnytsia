// cannon-es із поведінкою cannon.js 0.6.2, на яку розраховані гра й плагіни користувачів.
// Увесь код бере CANNON звідси, а не напряму з 'cannon-es'.
import * as CANNON_ES from 'cannon-es';

const { Body, ConvexPolyhedron, Vec3, World } = CANNON_ES;

// У cannon-es вісь циліндра — Y, у cannon.js була Z.
class Cylinder extends ConvexPolyhedron {
  constructor(radiusTop, radiusBottom, height, numSegments) {
    const N = numSegments;
    const vertices = [];
    const faces = [];
    const axes = [];
    const bottom = [];
    const top = [];
    for (let i = 0; i < N; i++) {
      const a = (2 * Math.PI * i) / N;
      const mid = (2 * Math.PI * (i + 0.5)) / N;
      const j = (i + 1) % N;
      vertices.push(new Vec3(radiusBottom * Math.cos(a), radiusBottom * Math.sin(a), -height / 2));
      vertices.push(new Vec3(radiusTop * Math.cos(a), radiusTop * Math.sin(a), height / 2));
      bottom.unshift(2 * i);
      top.push(2 * i + 1);
      faces.push([2 * j, 2 * j + 1, 2 * i + 1, 2 * i]);
      if (N % 2 === 1 || i < N / 2) axes.push(new Vec3(Math.cos(mid), Math.sin(mid), 0));
    }
    faces.push(top, bottom);
    axes.push(new Vec3(0, 0, 1));
    super({ vertices, faces, axes });
  }
}

// У cannon.js точка прикладання сили та імпульсу задавалась у світових координатах,
// у cannon-es — відносно центра тіла. Локальні варіанти всередині викликають ці самі методи.
const rel = new Vec3();
for (const name of ['applyForce', 'applyImpulse']) {
  const original = Body.prototype[name];
  Body.prototype[name] = function (vector, worldPoint) {
    if (!worldPoint) return original.call(this, vector);
    return original.call(this, vector, worldPoint.vsub(this.position, rel) || rel);
  };
}
for (const [name, base] of [
  ['applyLocalForce', 'applyForce'],
  ['applyLocalImpulse', 'applyImpulse'],
]) {
  Body.prototype[name] = function (localVector, localPoint = new Vec3()) {
    if (this.type !== Body.DYNAMIC) return;
    this[base](this.vectorToWorldFrame(localVector), this.pointToWorldFrame(localPoint));
  };
}

// cannon.js двічі додавала крок до часу світу, тож тіла засинали за пів секунди, а не за секунду.
const addBody = World.prototype.addBody;
World.prototype.addBody = function (body) {
  if (body.sleepTimeLimit === 1) body.sleepTimeLimit = 0.5;
  addBody.call(this, body);
};

// Старі назви методів, які можуть траплятися в плагінах.
Vec3.prototype.norm = Vec3.prototype.length;
Vec3.prototype.norm2 = Vec3.prototype.lengthSquared;
World.prototype.add = World.prototype.addBody;
World.prototype.remove = World.prototype.removeBody;

export const CANNON = { ...CANNON_ES, Cylinder };
