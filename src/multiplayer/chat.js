// Чат на екрані: журнал повідомлень і поле вводу (клавіша T).
import { snd } from '../audio/audio.js';
import { $ } from '../core/dom.js';
import { lock, unlock } from '../ui/pointer.js';

export function chatLine(text, col, name = 'chat') {
  snd(name, { vol: 0.5, gap: 200 });
  const el = $('#clog'),
    d = document.createElement('div');
  d.textContent = text;
  if (/^#[0-9a-f]{6}$/i.test(col || '')) d.style.borderColor = col;
  el.append(d);
  while (el.children.length > 6) el.firstChild.remove();
  setTimeout(() => d.remove(), 12000);
}

let send = null;

export function openChat(fn) {
  send = fn;
  unlock();
  $('#chat').style.display = 'block';
  $('#chat').focus();
}

function closeChat() {
  $('#chat').value = '';
  $('#chat').style.display = 'none';
  $('#chat').blur();
}

export function initChat() {
  $('#chat').addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') {
      const t = $('#chat').value.trim();
      if (t && send) send(t);
      closeChat();
      lock();
    } else if (ev.key === 'Escape') closeChat();
  });
}
