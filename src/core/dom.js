// Доступ до елементів сторінки та спливні повідомлення.

import { words } from './device.js';

export const $ = (s) => document.querySelector(s);

export const toast = (m) => {
  const t = $('#toast');
  t.textContent = words(m);
  if (toast.hook) toast.hook(String(m));
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), 2400);
};
