// Категорії інвентаря. Предмет може бути в кількох; чого тут немає, те з плагінів.
import { GLASS } from '../entities/glass.js';
import { KIND } from '../entities/plants.js';
import { G_ARMS, G_BEASTS, G_FLEET, G_FOOD, G_HOME, G_LOGIC, G_MUSIC, G_NATURE, G_PLAY, G_YARD } from '../entities/pack.js';

export const CATS = {
  item: {
    Основне: ['crate', 'bigcrate', 'plank', 'plate', 'barrel', 'wall', 'glass', 'glassarmor', 'wheel', 'ball', 'bigball', 'cone', 'ramp', 'jelly'],
    Дім: [...G_HOME, 'lamp', 'piano', 'camp', 'door'],
    Їжа: [...G_FOOD, 'duck'],
    Будова: [...G_YARD, 'plank', 'wall', 'ramp', 'door', 'elevator'],
    Скло: GLASS.map((o) => o.id),
    Техніка: ['car', 'tank', 'drone', 'heli', 'plane', 'mobil', 'sani', 'ledyanka', 'pl_Вантажний дрон', 'pump', 'canister', 'board', 'saucer', ...G_FLEET, 'horse', 'dragon'],
    Вибухи: ['xbarrel', 'dynamite', 'bomb', 'rocket', 'mine', 'cluster', 'gbomb', 'nuke', 'pl_Цар-бомба', 'firework', ...G_ARMS.slice(0, 8)],
    Зброя: ['turret', 'cannon', 'pl_Мегагармата', 'salvo', 'snowgun', 'target', 'catapult', 'flamer', 'tesla', 'wreck', 'ballista', 'boomer', 'freezer', 'smoke', 'flashb'],
    Живі: ['ragdoll', 'dog', 'chicken', 'penguin', 'robot', 'slime', 'cat', 'cow', 'zombie', ...G_BEASTS],
    Механізми: ['fan', 'magnet', 'tramp', 'conveyor', 'elevator', 'pump', 'portals', 'gzone', 'button', 'plateb', 'door', 'booster', 'carousel', 'mill', 'press', 'shred', 'giver', 'shield', 'wreck', 'catapult', 'lamp', ...G_LOGIC, 'tlight', 'hatch', 'pipe', 'noteblk'],
    Стихії: ['tornado', 'bhole', 'lava', 'pool', 'volcano', 'camp', ...G_NATURE],
    Розваги: ['bowling', 'goal', 'target', 'ball', 'bigball', 'tramp', 'firework', 'gift', 'domino', 'hoop', 'piano', 'disco', 'duck', 'jelly', 'carousel', 'ramp', ...G_PLAY, 'slide'],
    Музика: [...G_MUSIC, 'piano', 'radio', 'disco'],
    Зима: ['snowman', 'rollball', 'rink', 'snowgun', 'gift', 'penguin', 'xmas', 'ledyanka', 'sani', 'mobil'],
    Рослини: Object.keys(KIND),
  },
  tool: {
    Рухати: ['grab', 'use', 'push', 'gravgun', 'freeze', 'antigrav', 'balloon', 'teleport', 'hook', 'upright', 'plt_Точка доставки', 'pull', 'blow', 'swap', 'turn', 'lift', 'orbit', 'grow', 'shrink'],
    Стріляти: ['launcher', 'grenade', 'icegren', 'snowball', 'laser', 'water', 'fire', 'bolt', 'detonator', 'plt_Налаштування бомби', 'plt_Зарядити мегагармату', 'plt_Ціль мегагармати', 'plt_Меню мегагармати', 'boomt', 'chill'],
    Будувати: ['build', 'weld', 'clamp', 'remote', 'rope', 'axle', 'spring', 'thr', 'copy', 'multi', 'wand', 'paint', 'ruler', 'scan', 'remove', 'stack', 'wallt', 'bridget', 'ring', 'glue', 'area', 'repair', 'gardener', 'power', 'purge'],
  },
};
