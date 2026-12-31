// Дальність прогрузки й туман. Окремо від chunks.js, бо погоді й меню рослини не потрібні.
import { pc } from '../core/device.js';
import { SET } from '../core/settings.js';

export const CHUNK = 32;

// Додаткові камери (портали): f — що бачить, x, z — де стоїть.
export const sights = [];

export const VIEWS = [3, 4, 6, 8, 10, 16, 24, 32, 48, 64]; // дальність прогрузки в чанках

// Дальність трави. 1 — лише жива трава поруч, далі її продовжують кільця рідших і ширших стебел.
export const GRASS_VIEWS = [1, 2, 3, 4, 6, 8, 10, 16, 24, 32, 48, 64];

export const grassChunks = () => (GRASS_VIEWS.includes(SET.gview) ? SET.gview : 1);

export const viewChunks = () => (VIEWS.includes(SET.view) ? SET.view : pc() ? 6 : 4);

// До 10 чанків усі дерева справжні. На більшій дальності справжні лише поруч, далі їхні знімки (far.js).
export const nearChunks = () => (viewChunks() > 10 ? 6 : viewChunks());

// Туман закінчується там, де чанки точно вже завантажені, тому їхньої появи не видно.
export const fogFar = () => {
  const far = viewChunks() * CHUNK - 2,
    k = SET.fogK > 0 ? 1 - Math.min(90, SET.fogK) / 100 : 1; // густіший туман із меню
  return Math.max(12, (SET.weather ? Math.min(110, far) : far) * k);
};

export const fogNear = () => (SET.weather ? Math.min(70, fogFar() * 0.63) : fogFar() * 0.37);
