// Доступ до елементів сторінки та спливні повідомлення.

export const $ = (s) => document.querySelector(s);

export const toast = (m) => {
  const t = $('#toast');
  t.textContent = m;
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), 2400);
};
