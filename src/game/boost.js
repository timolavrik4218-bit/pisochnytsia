// Тимчасові ефекти гравця: від їжі, вмінь і пасток.
import { toast } from '../core/dom.js';

const on = {};

const NAMES = { speed: 'Швидкість', jump: 'Стрибок', fire: 'Вогняний подих', frost: 'Крижаний подих', tall: 'Велетень', hide: 'Невидимка', slow: 'У павутині' };

export function boost(k, v, t, say) {
  on[k] = { v, t };
  if (say) toast(say);
  show();
}

export const buff = (k, def = 1) => (on[k] ? on[k].v : def);

export function boostOff(k) {
  if (k) delete on[k];
  else for (const x in on) delete on[x];
  show();
}

let el = null,
  was = '';

function show() {
  if (!el) {
    el = document.createElement('div');
    el.id = 'buffs';
    document.body.append(el);
  }
  const t = Object.entries(on)
    .map(([k, o]) => (NAMES[k] || k) + ' ' + Math.ceil(o.t) + ' с')
    .join(' · ');
  if (t !== was) el.textContent = was = t;
}

export function boostTick(dt) {
  let any = false;
  for (const k in on) {
    any = true;
    on[k].t -= dt;
    if (on[k].t <= 0) delete on[k];
  }
  if (any) show();
}
