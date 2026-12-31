// Звукові файли з public/sounds. Звідки кожен — у public/sounds/CREDITS.md.

// Назва → скільки є варіантів: hitWood1.mp3 … hitWood4.mp3.
export const BANK = {
  click: 2, slot: 2, open: 1, close: 1, no: 1, ok: 1, chat: 1, join: 1, leave: 1, win: 2, lose: 1, score: 4, spawn: 2, remove: 2, copy: 1,
  switchOn: 2, switchOff: 2, grab: 2, drop: 1, push: 2, gravgun: 2, powerUp: 1, powerDown: 1, ignite: 2, fizz: 1, install: 1, spray: 2, inflate: 1,
  pop: 1, throw: 2, pin: 1, freeze: 2, rocket: 1, rope: 2, weld: 1, spring: 3, clamp: 1, axle: 1, unlink: 1, portal: 2, warp: 2, fail: 1, lowFuel: 1,
  pour: 1, full: 1, beep: 1, link: 1, stepGrass: 4, stepSnow: 5, stepStone: 5, stepWood: 5, stepMetal: 3, stepWater: 3, jump: 2, land: 3, hitWood: 4,
  hitMetal: 4, hitHeavy: 3, hitGlass: 3, hitStone: 4, hitSoft: 4, hitBody: 4, hitTin: 4, hitBall: 2, hitPlank: 4, glassBreak: 4, glassCrack: 3,
  boom: 3, boomSmall: 3, boomBig: 2, boomSub: 2, nuke: 1, cannon: 3, gun: 2, firework: 3, dog: 2, chick: 3, penguin: 2, robot: 4, slime: 4, laugh: 1,
  gift: 2, cheer: 1, leaf: 3, treeFall: 2, splash: 4, engineStart: 1, horn: 1, nitro: 1, doorOpen: 1, doorClose: 1, skid: 1, bird: 4,
  dig: 4, mine: 4, hiss: 2, portalShot: 4, portalOff: 2, cat: 3, cow: 2, zombie: 3, quack: 2, note: 1, drum: 1, zap: 2, thunder: 1,
};

// Безперервні звуки: loop-назва.mp3. На початку й у кінці файлу по 0,1 с запасу, щоб петля не клацала.
export const LOOPS = [
  'car', 'tank', 'plane', 'heli', 'drone', 'jet', 'fan', 'fire', 'water', 'rain', 'wind', 'fuse', 'laser', 'hum', 'hole', 'field', 'lift', 'belt',
  'lava', 'pump', 'quake', 'portal',
];
