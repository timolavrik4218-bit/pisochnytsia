// Вибір матеріалу для будівництва.
import { S } from '../core/state.js';
import { $ } from '../core/dom.js';
import { BM } from '../entities/blocks.js';
import { curTool } from './hotbar.js';

export let bmat = 0;

export function renderMats() {
  const el = $('#mats');
  el.innerHTML = '';
  BM.forEach((B, i) => {
    const b = document.createElement('button');
    b.className = i === bmat ? 'on' : '';
    const sw = document.createElement('i');
    sw.style.background = B.c;
    b.append(sw, document.createTextNode(B.n));
    b.onclick = () => {
      bmat = i;
      renderMats();
    };
    el.append(b);
  });
}

export function updMats() {
  document.body.classList.toggle('building', !S.ctl && curTool() === 'build');
}
