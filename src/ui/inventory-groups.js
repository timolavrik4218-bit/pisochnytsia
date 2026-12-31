// Категорії інвентаря. Предмет може бути в кількох; чого тут немає, те з плагінів.
import { GLASS } from '../entities/glass.js';
import { KIND } from '../entities/plants.js';

export const CATS = {
  item: {
    Основне: ['crate', 'bigcrate', 'plank', 'plate', 'barrel', 'wall', 'glass', 'glassarmor', 'wheel', 'ball', 'bigball'],
    Скло: GLASS.map((o) => o.id),
    Техніка: ['car', 'tank', 'drone', 'heli', 'plane', 'mobil', 'sani', 'ledyanka', 'pl_Вантажний дрон', 'pump', 'canister'],
    Вибухи: ['xbarrel', 'dynamite', 'bomb', 'rocket', 'mine', 'cluster', 'gbomb', 'nuke', 'pl_Цар-бомба', 'firework'],
    Зброя: ['turret', 'cannon', 'pl_Мегагармата', 'salvo', 'snowgun', 'target'],
    Живі: ['ragdoll', 'dog', 'chicken', 'penguin', 'robot', 'slime'],
    Механізми: ['fan', 'magnet', 'tramp', 'conveyor', 'elevator', 'pump', 'portals', 'gzone'],
    Стихії: ['tornado', 'bhole', 'lava', 'pool'],
    Розваги: ['bowling', 'goal', 'target', 'ball', 'bigball', 'tramp', 'firework', 'gift'],
    Зима: ['snowman', 'rollball', 'rink', 'snowgun', 'gift', 'penguin', 'xmas', 'ledyanka', 'sani', 'mobil'],
    Рослини: Object.keys(KIND),
  },
  tool: {
    Рухати: ['grab', 'use', 'push', 'gravgun', 'freeze', 'antigrav', 'balloon', 'teleport', 'plt_Точка доставки'],
    Стріляти: ['launcher', 'grenade', 'icegren', 'snowball', 'laser', 'water', 'fire', 'detonator', 'plt_Налаштування бомби', 'plt_Зарядити мегагармату', 'plt_Ціль мегагармати', 'plt_Меню мегагармати'],
    Будувати: ['build', 'weld', 'clamp', 'remote', 'rope', 'axle', 'spring', 'thr', 'copy', 'paint', 'remove'],
  },
};
