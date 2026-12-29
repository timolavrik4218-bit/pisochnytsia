// Фізичний світ і контактні матеріали.
import { CANNON } from './cannon.js';

export const world = new CANNON.World();

world.gravity.set(0, -9.82, 0);

world.broadphase = new CANNON.SAPBroadphase(world);

world.solver.iterations = 10;

world.allowSleep = true;

export const M0 = new CANNON.Material('d');

export const MB = new CANNON.Material('b');

world.addContactMaterial(new CANNON.ContactMaterial(M0, M0, { friction: 0.4, restitution: 0.15 }));

world.addContactMaterial(new CANNON.ContactMaterial(MB, M0, { friction: 0.3, restitution: 0.85 }));

world.addContactMaterial(new CANNON.ContactMaterial(MB, MB, { friction: 0.3, restitution: 0.85 }));

export const MC = new CANNON.Material('c');

world.addContactMaterial(new CANNON.ContactMaterial(MC, M0, { friction: 0, restitution: 0.05 }));

world.addContactMaterial(new CANNON.ContactMaterial(MC, MB, { friction: 0, restitution: 0.5 }));

// Лід: слизько всім.
export const MI = new CANNON.Material('i');

for (const m of [M0, MB, MC]) world.addContactMaterial(new CANNON.ContactMaterial(MI, m, { friction: m === MC ? 0 : 0.015, restitution: 0.1 }));

export const UP = new CANNON.Vec3(0, 1, 0);
