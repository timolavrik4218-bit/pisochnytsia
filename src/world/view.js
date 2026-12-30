// Дальність прогрузки й туман. Окремо від chunks.js, бо погоді й меню рослини не потрібні.
import { pc } from '../core/device.js';
import { SET } from '../core/settings.js';

export const CHUNK = 32;

export const VIEWS = [3, 4, 6, 8, 10]; // дальність прогрузки в чанках

export const viewChunks = () => (VIEWS.includes(SET.view) ? SET.view : pc() ? 6 : 4);

// Туман закінчується там, де чанки точно вже завантажені, тому їхньої появи не видно.
export const fogFar = () => {
  const far = viewChunks() * CHUNK - 2;
  return SET.weather ? Math.min(110, far) : far;
};

export const fogNear = () => (viewChunks() * CHUNK - 2) * 0.37;
