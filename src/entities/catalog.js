// Список предметів інвентаря та створення за id.
import * as THREE from 'three';
import { canister, canisterVis, pump, pumpVis } from './fuel.js';
import { CANNON } from '../physics/cannon.js';
import { ground, tilt } from '../world/terrain.js';
import { BM, makeBlock } from './blocks.js';
import { GLASS_SP } from './glass.js';
import { V, ballEnt, boxEnt, mesh } from './core.js';
import {
  convVis,
  conveyor,
  elevVis,
  elevator,
  fan,
  fanVis,
  gzone,
  gzoneVis,
  magnet,
  magnetVis,
  portals,
  portalsVis,
} from './devices.js';
import {
  bomb,
  bombVis,
  clusterBomb,
  clusterVis,
  dynVis,
  dynamite,
  firework,
  fireworkVis,
  gbomb,
  gbombVis,
  grenade,
  mine,
  mineVis,
  nuke,
  nukeVis,
  rocket,
  rocketVis,
} from './explosives.js';
import { blackHole, holeVis, lava, lavaVis, pool, poolVis, tornado, tornadoVis } from './nature.js';
import { chickVis, chicken, dog, dogVis, robot, robotVis, slime, slimeVis } from './npc.js';
import { KIND, SIZES, plant, plantVis } from './plants.js';
import {
  balloon,
  barrel,
  barrelVis,
  brick,
  brickWall,
  trampVis,
  trampoline,
  wallVis,
  wheel,
  wheelVis,
} from './props.js';
import { ragdoll, ragdollVis } from './ragdoll.js';
import { bball, bowlVis, bowling, goal, goalVis, pin, target, targetVis } from './sport.js';
import { bullet, cannon, cannonVis, salvo, salvoVis, turret, turretVis } from './weapons.js';
import * as FUN from './fun.js';
import * as MACH from './machines.js';
import * as CREA from './creatures.js';
import { PACK, PACK_X } from './pack.js';
import * as HOV from '../vehicles/hover.js';
import { api } from '../plugins/api.js';
import { MT } from '../render/materials.js';
import { car, carVis } from '../vehicles/car.js';
import { drone, droneVis } from '../vehicles/drone.js';
import { heli, heliVis } from '../vehicles/heli.js';
import { plane, planeVis } from '../vehicles/plane.js';
import { mobil, mobilVis, saniVis, sani, saucer, saucerVis } from '../vehicles/sled.js';
import { tank, tankVis } from '../vehicles/tank.js';
import { gift, giftVis, penguin, penguinVis, rink, rinkVis, rollBall, rollVis, snowball, snowgun, snowgunVis, snowman, snowmanVis, xmas, xmasVis } from './winter.js';

export const SP = [
  {
    id: 'crate',
    name: 'Ящик',
    vis: () => mesh(new THREE.BoxGeometry(1, 1, 1), MT.crate),
    make: (p) => boxEnt('Ящик', [1, 1, 1], { x: p.x, y: p.y + 0.55, z: p.z }, MT.crate, 10),
  },
  {
    id: 'bigcrate',
    name: 'Великий ящик',
    vis: () => mesh(new THREE.BoxGeometry(2, 2, 2), MT.crate),
    make: (p) => boxEnt('Великий ящик', [2, 2, 2], { x: p.x, y: p.y + 1.05, z: p.z }, MT.crate, 60),
  },
  {
    id: 'plank',
    name: 'Дошка',
    vis: () => mesh(new THREE.BoxGeometry(4, 0.2, 1), MT.plank),
    make: (p) => boxEnt('Дошка', [4, 0.2, 1], { x: p.x, y: p.y + 0.15, z: p.z }, MT.plank, 12),
  },
  {
    id: 'plate',
    name: 'Сталева плита',
    vis: () => mesh(new THREE.BoxGeometry(2, 0.15, 2), MT.metal),
    make: (p) => boxEnt('Сталева плита', [2, 0.15, 2], { x: p.x, y: p.y + 0.1, z: p.z }, MT.metal, 40),
  },
  {
    id: 'ball',
    name: "М'яч",
    vis: () => mesh(new THREE.SphereGeometry(0.5, 24, 16), MT.ball),
    make: (p) => ballEnt("М'яч", 0.5, { x: p.x, y: p.y + 0.55, z: p.z }, MT.ball, 3, true),
  },
  { id: 'barrel', name: 'Бочка', vis: () => barrelVis(false), make: (p) => barrel(p, false) },
  { id: 'canister', name: 'Каністра', vis: canisterVis, make: (p) => canister(p) },
  { id: 'pump', name: 'Заправка', vis: pumpVis, make: (p) => pump(p) },
  { id: 'xbarrel', name: 'Вибухова бочка', vis: () => barrelVis(true), make: (p) => barrel(p, true) },
  { id: 'ragdoll', name: 'Лялька', vis: ragdollVis, make: (p) => ragdoll(p) },
  { id: 'rocket', name: 'Ракета', vis: rocketVis, make: (p) => rocket(p) },
  {
    id: 'bomb',
    name: 'Бомба',
    vis: bombVis,
    make: (p) => bomb(new CANNON.Vec3(p.x, p.y + 0.27, p.z), false),
  },
  { id: 'drone', name: 'Дрон', vis: droneVis, make: (p) => drone(p) },
  { id: 'car', name: 'Машина', vis: carVis, make: (p) => car(p) },
  { id: 'tramp', name: 'Батут', vis: trampVis, make: (p) => trampoline(p) },
  { id: 'turret', name: 'Турель', vis: turretVis, make: (p) => turret(p) },
  { id: 'dynamite', name: 'Динаміт', vis: dynVis, make: (p) => dynamite(p) },
  { id: 'wall', name: 'Цегляна стіна', vis: wallVis, make: (p) => brickWall(p) },
  { id: 'bowling', name: 'Кеглі', vis: bowlVis, make: (p) => bowling(p) },
  { id: 'fan', name: 'Вентилятор', vis: fanVis, make: (p) => fan(p) },
  { id: 'magnet', name: 'Магніт', vis: magnetVis, make: (p) => magnet(p) },
  { id: 'bhole', name: 'Чорна діра', vis: holeVis, make: (p) => blackHole(p) },
  { id: 'nuke', name: 'Ядерна бомба', vis: nukeVis, make: (p) => nuke(p) },
  ...GLASS_SP,
  { id: 'wheel', name: 'Колесо', vis: wheelVis, make: (p) => wheel(p) },
  { id: 'firework', name: 'Феєрверк', vis: () => fireworkVis(), make: (p) => firework(p) },
  { id: 'tank', name: 'Танк', vis: tankVis, make: (p) => tank(p) },
  { id: 'plane', name: 'Літак', vis: planeVis, make: (p) => plane(p) },
  { id: 'slime', name: 'Слайм', vis: () => slimeVis(0.8), make: (p) => slime(p, 3) },
  { id: 'cluster', name: 'Касетна бомба', vis: clusterVis, make: (p) => clusterBomb(p) },
  { id: 'heli', name: 'Гелікоптер', vis: heliVis, make: (p) => heli(p) },
  { id: 'salvo', name: 'Ракетна установка', vis: salvoVis, make: (p) => salvo(p) },
  { id: 'mine', name: 'Міна', vis: mineVis, make: (p) => mine(p) },
  { id: 'gzone', name: 'Антигравітаційна зона', vis: gzoneVis, make: (p) => gzone(p) },
  { id: 'conveyor', name: 'Конвеєр', vis: convVis, make: (p) => conveyor(p) },
  { id: 'goal', name: 'Футбольні ворота', vis: goalVis, make: (p) => goal(p) },
  { id: 'dog', name: 'Собака', vis: dogVis, make: (p) => dog(p) },
  { id: 'tornado', name: 'Торнадо', vis: tornadoVis, make: (p) => tornado(p) },
  { id: 'pool', name: 'Басейн', vis: poolVis, make: (p) => pool(p) },
  { id: 'portals', name: 'Портали', vis: portalsVis, make: (p) => portals(p) },
  { id: 'cannon', name: 'Гармата', vis: cannonVis, make: (p) => cannon(p) },
  { id: 'gbomb', name: 'Гравібомба', vis: gbombVis, make: (p) => gbomb(p) },
  { id: 'elevator', name: 'Ліфт', vis: elevVis, make: (p) => elevator(p) },
  { id: 'lava', name: 'Лава', vis: lavaVis, make: (p) => lava(p) },
  { id: 'target', name: 'Мішень', vis: targetVis, make: (p) => target(p) },
  { id: 'chicken', name: 'Курча', vis: chickVis, make: (p) => chicken(p) },
  { id: 'robot', name: 'Робот', vis: robotVis, make: (p) => robot(p) },
  {
    id: 'bigball',
    name: 'Великий м’яч',
    vis: () => mesh(new THREE.SphereGeometry(1.5, 28, 18), MT.ball),
    make: (p) => ballEnt('Великий м’яч', 1.5, { x: p.x, y: p.y + 1.55, z: p.z }, MT.ball, 15, true),
  },
  { id: 'ledyanka', name: 'Льодянка', vis: saucerVis, make: (p) => saucer(p) },
  { id: 'sani', name: 'Сани', vis: saniVis, make: (p) => sani(p) },
  { id: 'mobil', name: 'Снігохід', vis: mobilVis, make: (p) => mobil(p) },
  { id: 'snowman', name: 'Сніговик', vis: snowmanVis, make: (p) => snowman(p) },
  { id: 'rollball', name: 'Снігова куля', vis: rollVis, make: (p) => rollBall(p) },
  { id: 'rink', name: 'Ковзанка', vis: rinkVis, make: (p) => rink(p) },
  { id: 'snowgun', name: 'Снігова гармата', vis: snowgunVis, make: (p) => snowgun(p) },
  { id: 'gift', name: 'Подарунок', vis: giftVis, make: (p) => gift(p) },
  { id: 'penguin', name: 'Пінгвін', vis: penguinVis, make: (p) => penguin(p) },
  { id: 'xmas', name: 'Новорічна ялинка', vis: xmasVis, make: (p) => xmas(p) },
  { id: 'domino', name: 'Доміно', vis: FUN.dominoVis, make: (p) => FUN.domino(p) },
  { id: 'cone', name: 'Дорожній конус', vis: FUN.coneVis, make: (p) => FUN.cone(p) },
  { id: 'ramp', name: 'Рампа', vis: FUN.rampVis, make: (p) => FUN.ramp(p) },
  { id: 'jelly', name: 'Желе', vis: FUN.jellyVis, make: (p) => FUN.jelly(p) },
  { id: 'duck', name: 'Гумова качка', vis: FUN.duckVis, make: (p) => FUN.duck(p) },
  { id: 'hoop', name: 'Баскетбольне кільце', vis: FUN.hoopVis, make: (p) => FUN.hoop(p) },
  { id: 'piano', name: 'Піаніно', vis: FUN.pianoVis, make: (p) => FUN.piano(p) },
  { id: 'camp', name: 'Багаття', vis: FUN.campVis, make: (p) => FUN.camp(p) },
  { id: 'lamp', name: 'Ліхтар', vis: FUN.lampVis, make: (p) => FUN.lamp(p) },
  { id: 'disco', name: 'Диско-куля', vis: FUN.discoVis, make: (p) => FUN.disco(p) },
  { id: 'wreck', name: 'Куля-руйнівниця', vis: MACH.wreckVis, make: (p) => MACH.wreck(p) },
  { id: 'mill', name: 'Вітряк', vis: MACH.millVis, make: (p) => MACH.mill(p) },
  { id: 'carousel', name: 'Карусель', vis: MACH.carouselVis, make: (p) => MACH.carousel(p) },
  { id: 'press', name: 'Прес', vis: MACH.pressVis, make: (p) => MACH.press(p) },
  { id: 'catapult', name: 'Катапульта', vis: MACH.catapultVis, make: (p) => MACH.catapult(p) },
  { id: 'booster', name: 'Прискорювач', vis: MACH.boosterVis, make: (p) => MACH.booster(p) },
  { id: 'flamer', name: 'Вогнемет', vis: MACH.flamerVis, make: (p) => MACH.flamer(p) },
  { id: 'tesla', name: 'Тесла-вежа', vis: MACH.teslaVis, make: (p) => MACH.tesla(p) },
  { id: 'button', name: 'Кнопка', vis: MACH.buttonVis, make: (p) => MACH.button(p) },
  { id: 'plateb', name: 'Натискна плита', vis: MACH.plateVis, make: (p) => MACH.pressPlate(p) },
  { id: 'door', name: 'Двері', vis: MACH.doorVis, make: (p) => MACH.door(p) },
  { id: 'giver', name: 'Роздавач', vis: MACH.giverVis, make: (p) => MACH.giver(p) },
  { id: 'shred', name: 'Знищувач', vis: MACH.shredVis, make: (p) => MACH.shredder(p) },
  { id: 'shield', name: 'Генератор щита', vis: MACH.shieldVis, make: (p) => MACH.shield(p) },
  { id: 'volcano', name: 'Вулкан', vis: MACH.volcanoVis, make: (p) => MACH.volcano(p) },
  { id: 'cat', name: 'Кіт', vis: CREA.catVis, make: (p) => CREA.cat(p) },
  { id: 'cow', name: 'Корова', vis: CREA.cowVis, make: (p) => CREA.cow(p) },
  { id: 'zombie', name: 'Зомбі', vis: CREA.zombieVis, make: (p) => CREA.zombie(p) },
  { id: 'board', name: 'Ховерборд', vis: HOV.boardVis, make: (p) => HOV.board(p) },
  { id: 'saucer', name: 'Літаюча тарілка', vis: HOV.ufoVis, make: (p) => HOV.ufo(p) },
  ...PACK,
  ...Object.keys(KIND).map((k) => ({ id: k, name: KIND[k].name, vis: () => plantVis(k), make: (p) => plant(p, k) })),
];

// Те, чого немає в інвентарі, але має бачити друг.
const small = (lvl) => ({ make: (p) => slime(p, lvl) });

const XTRA = {
  ...PACK_X,
  hball: { make: (p) => FUN.hball(p) },
  scrap: { make: (p) => MACH.scrap(p) },
  lavarock: { make: (p) => MACH.lavaRock(p) },
  slime1: small(1),
  slime2: small(2),
  grenade: { make: (p) => grenade(p, { x: 0, y: 0, z: 0 }) },
  bullet: { make: (p) => bullet(p, { x: 0, y: 0, z: 0 }) },
  shot: { make: (p) => ballEnt('Ядро', 0.22, p, MT.iron, 15, false) },
  meteor: { make: (p) => ballEnt('Метеорит', 0.5, p, MT.basalt, 30, false) },
  slime: { make: (p) => slime(p, 3) },
  balloon: { make: (p) => balloon(p) },
  brick: { make: (p) => brick(p) },
  pin: { make: (p) => pin(p) },
  bball: { make: (p) => bball(p) },
  snowball: { make: (p) => snowball(p) },
};

for (let i = 0; i < 6; i++) XTRA['dom' + i] = { make: (p) => FUN.domPiece(p, i) };

// Менші й більші рослини з лісу.
BM.forEach((_, i) => (XTRA['blk' + i] = { make: (p) => makeBlock(i, p) }));

for (const k in KIND) for (const z in SIZES) if (z) XTRA[k + z] = { make: (p) => plant(p, k, SIZES[z]) };

// Ці стоять рівно й на схилі.
const LEVEL = new Set(['Торнадо', 'Чорна діра', 'Басейн', 'Антигравітаційна зона', 'Ліфт', 'Дрон', 'Курча', 'Собака', 'Робот', 'Слайм', 'Пінгвін', 'Новорічна ялинка', 'Снігова куля',
  'Баскетбольне кільце', 'Ліхтар', 'Диско-куля', 'Карусель', 'Тесла-вежа', 'Кнопка', 'Роздавач', 'Знищувач', 'Генератор щита', 'Вулкан', 'Кіт', 'Корова', 'Зомбі', 'Ховерборд', 'Літаюча тарілка', 'Сходи', 'Світлофор', 'Прапор', 'Вказівник', 'Паркан', 'Драбина', 'Лунка для гольфу', 'Громовідвід', 'Датчик руху', 'Копіювальний апарат', 'Повітряна куля', 'Ракетоплан', 'Бойовий робот', 'Дощова хмарка', 'Біла діра', 'Зона часу', 'Ваги', 'Важіль', 'Таймер', 'Поворотний стіл', 'Арка з секундоміром', 'Фарбувальна арка', 'Музична доріжка', 'Бампер', 'Гейзер', 'Кінь', 'Дракон', 'Ігровий автомат', 'Поливалка']);

// Кладе щойно поставлений предмет на схил. p — точка на землі.
export function sit(e, p) {
  if (e.parts.length !== 1 || e.plant || e.block || LEVEL.has(e.kind) || e.beast || p.y > ground(p.x, p.z) + 0.3) return;
  const q = tilt(p.x, p.z);
  if (!q) return;
  const { body: b, mesh: m } = e.parts[0];
  q.vmult(b.position.vsub(V(p)), b.position);
  b.position.vadd(V(p), b.position);
  q.mult(b.quaternion, b.quaternion);
  m.position.copy(b.position);
  m.quaternion.copy(b.quaternion);
}

export function place(id, p) {
  const d = SP.find((x) => x.id === id) || XTRA[id];
  if (!d) return null;
  const e = d.make(p, api);
  if (e && e.parts) e.sid = id;
  return e;
}
