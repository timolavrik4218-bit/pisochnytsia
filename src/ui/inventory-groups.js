// Категорії інвентаря. Предмет може бути в кількох; чого тут немає, те з плагінів.
import { GLASS } from '../entities/glass.js';
import { KIND } from '../entities/plants.js';

export const CATS = {
  item: {
    Основне: ['crate', 'bigcrate', 'plank', 'plate', 'barrel', 'wall', 'glass', 'glassarmor', 'wheel', 'ball', 'bigball', 'cone', 'ramp', 'jelly'],
    Скло: GLASS.map((o) => o.id),
    Техніка: ['car', 'tank', 'drone', 'heli', 'plane', 'mobil', 'sani', 'ledyanka', 'pl_Вантажний дрон', 'pump', 'canister', 'board', 'saucer'],
    Вибухи: ['xbarrel', 'dynamite', 'bomb', 'rocket', 'mine', 'cluster', 'gbomb', 'nuke', 'pl_Цар-бомба', 'firework'],
    Зброя: ['turret', 'cannon', 'pl_Мегагармата', 'salvo', 'snowgun', 'target', 'catapult', 'flamer', 'tesla', 'wreck'],
    Живі: ['ragdoll', 'dog', 'chicken', 'penguin', 'robot', 'slime', 'cat', 'cow', 'zombie'],
    Механізми: ['fan', 'magnet', 'tramp', 'conveyor', 'elevator', 'pump', 'portals', 'gzone', 'button', 'plateb', 'door', 'booster', 'carousel', 'mill', 'press', 'shred', 'giver', 'shield', 'wreck', 'catapult', 'lamp'],
    Стихії: ['tornado', 'bhole', 'lava', 'pool', 'volcano', 'camp'],
    Розваги: ['bowling', 'goal', 'target', 'ball', 'bigball', 'tramp', 'firework', 'gift', 'domino', 'hoop', 'piano', 'disco', 'duck', 'jelly', 'carousel', 'ramp'],
    Зима: ['snowman', 'rollball', 'rink', 'snowgun', 'gift', 'penguin', 'xmas', 'ledyanka', 'sani', 'mobil'],
    Рослини: Object.keys(KIND),
  },
  tool: {
    Рухати: ['grab', 'use', 'push', 'gravgun', 'freeze', 'antigrav', 'balloon', 'teleport', 'hook', 'upright', 'plt_Точка доставки'],
    Стріляти: ['launcher', 'grenade', 'icegren', 'snowball', 'laser', 'water', 'fire', 'bolt', 'detonator', 'plt_Налаштування бомби', 'plt_Зарядити мегагармату', 'plt_Ціль мегагармати', 'plt_Меню мегагармати'],
    Будувати: ['build', 'weld', 'clamp', 'remote', 'rope', 'axle', 'spring', 'thr', 'copy', 'multi', 'wand', 'paint', 'ruler', 'scan', 'remove'],
  },
};
