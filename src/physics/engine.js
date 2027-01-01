// Котрий рушій рахує фізику. PhysX важить понад мегабайт, тож завантажується лише тоді, коли його вибрано.
import { toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';

export const ENGINES = ['Звичайний', 'PhysX'];

let now = 0, // що працює насправді
  failed = false, // PhysX вибрано, але він не запустився
  mod = null;

const told = []; // кому сказати, коли PhysX запрацює

export const engine = () => now;

// Що показувати в меню: поки PhysX вантажиться, вибраним уже є він.
export const engineShown = () => (SET.px && !failed ? 1 : now);

// Прошарок PhysX, якщо фізику рахує він.
export const px = () => (now ? mod : null);

export const onEngine = (f) => told.push(f);

export async function startEngine() {
  const want = SET.px ? 1 : 0;
  failed = false;
  if (want === now) return true;
  try {
    mod = mod || (await import('./physx.js'));
    if (want !== (SET.px ? 1 : 0)) return false; // поки завантажувався, вибрали інше
    await mod.usePhysx(!!want);
    now = want;
    if (now) for (const f of told) f(mod);
    return true;
  } catch (e) {
    console.warn(e);
    failed = true;
    return false;
  }
}

export async function setEngine(i) {
  SET.px = i;
  saveSet();
  if (await startEngine()) toast(i ? 'Фізику рахує PhysX' : 'Фізику рахує звичайний рушій');
  else if (now !== i) {
    SET.px = now;
    saveSet();
    toast('PhysX не запустився: цей пристрій його не підтримує або немає інтернету');
  }
}
