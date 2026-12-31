// Звук: завантаження файлів, відтворення з відстанню й напрямком, безперервні звуки.
import { SET } from '../core/settings.js';
import { cam } from '../render/renderer.js';
import { BANK, LOOPS } from './bank.js';

let AC = null,
  out = null;

const bufs = new Map(), // файл → розкодований звук
  last = new Map(), // звук → коли востаннє грав
  own = new Map(), // назва → звуки зі свого набору гравця
  loops = new Map(); // ключ → безперервний звук, що грає

const VOICES = 28;
let voices = 0;

/* Гучність */

export const volume = () => (Number.isFinite(SET.vol) ? Math.max(0, Math.min(1, SET.vol / 100)) : 0.8);

export function setVolume(v) {
  SET.vol = v;
  if (out) out.gain.setTargetAtTime(volume(), AC.currentTime, 0.03);
}

/* Завантаження */

// Старі Safari знають лише зворотні виклики, нові браузери повертають ще й обіцянку.
const decode = (d) =>
  new Promise((ok, no) => {
    const q = AC.decodeAudioData(d, ok, no);
    if (q) q.catch(() => {});
  });

async function load(name) {
  try {
    const r = await fetch(import.meta.env.BASE_URL + 'sounds/' + name + '.mp3');
    if (!r.ok) return;
    const d = await r.arrayBuffer();
    bufs.set(name, await decode(d));
  } catch (e) {}
}

async function loadAll() {
  const list = Object.keys(BANK).flatMap((k) => Array.from({ length: BANK[k] }, (_, i) => k + (i + 1)));
  list.push(...LOOPS.map((k) => 'loop-' + k));
  const next = async () => {
    while (list.length) await load(list.shift());
  };
  await Promise.all(Array.from({ length: 6 }, next));
}

// Браузер дозволяє звук лише після першого дотику чи клавіші.
export function audioInit() {
  if (AC) {
    if (AC.state === 'suspended') AC.resume().catch(() => {});
    return;
  }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const c = AC.createDynamicsCompressor();
    out = AC.createGain();
    out.gain.value = volume();
    out.connect(c);
    c.connect(AC.destination);
    loadAll();
    ready.forEach((f) => f());
    setInterval(watchdog, 400);
  } catch (e) {
    AC = null;
  }
}

const ready = [];

// Виконує f, щойно звук увімкнеться (або відразу).
export const onAudio = (f) => (AC ? f() : ready.push(f));

export const audioOn = () => !!AC;

/* Свій набір */

// Вирівнює гучність під звуки гри: найгучніші 0,1 с мають однакову силу.
function level(buf, want) {
  const n = Math.round(buf.sampleRate * 0.1);
  let best = 0,
    peak = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const x = buf.getChannelData(c);
    for (let i = 0; i < x.length; i += n) {
      const end = Math.min(x.length, i + n);
      let s = 0;
      for (let j = i; j < end; j++) {
        s += x[j] * x[j];
        peak = Math.max(peak, Math.abs(x[j]));
      }
      best = Math.max(best, Math.sqrt(s / n));
    }
  }
  if (!peak) return;
  const k = Math.min(want / best, 0.92 / peak);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const x = buf.getChannelData(c);
    for (let i = 0; i < x.length; i++) x[i] *= k;
  }
}

// Зшиває кінець із початком і додає запас по 0,1 с, як у петель гри.
function ring(buf) {
  const r = buf.sampleRate,
    pad = Math.round(r * 0.1),
    mix = Math.min(Math.round(r * 0.2), buf.length >> 2),
    len = buf.length - mix;
  if (len < pad * 2) return buf;
  const b = AC.createBuffer(buf.numberOfChannels, len + pad * 2, r);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const x = buf.getChannelData(c).slice(),
      y = b.getChannelData(c);
    for (let i = 0; i < mix; i++) x[i] = x[i] * Math.sqrt(i / mix) + x[len + i] * Math.sqrt(1 - i / mix);
    y.set(x.subarray(len - pad, len), 0);
    y.set(x.subarray(0, len), pad);
    y.set(x.subarray(0, pad), pad + len);
  }
  return b;
}

const cooked = new WeakMap(); // файл → готовий звук, щоб заміна одного не перечитувала весь набір

// Замінює звуки гри своїми: [[назва, Blob], …]. Порожній список повертає стандартні. Повертає файли, які не розкодувалися.
export async function setOwn(list) {
  const got = new Map();
  const bad = new Set();
  for (const [name, blob] of list) {
    try {
      if (!cooked.has(blob)) {
        const b = await decode(await blob.arrayBuffer()),
          loop = name.startsWith('loop-');
        level(b, loop ? 0.18 : 0.25);
        cooked.set(blob, loop ? ring(b) : b);
      }
      if (!got.has(name)) got.set(name, []);
      got.get(name).push(cooked.get(blob));
    } catch (e) {
      bad.add(blob);
    }
  }
  own.clear();
  for (const [k, v] of got) own.set(k, v);
  for (const [key, l] of loops) stop(key, l);
  return bad;
}

// Підключає програвач музики повз гучність звуків.
export function musicOut(el) {
  const g = AC.createGain();
  g.gain.value = 0;
  AC.createMediaElementSource(el).connect(g);
  g.connect(AC.destination);
  return g;
}

/* Окремі звуки */

// Наскільки гучно й з якого боку чути точку at.
function place(at, far) {
  if (!at) return [1, 0, 0];
  const p = cam.position,
    dx = at.x - p.x,
    dy = at.y - p.y,
    dz = at.z - p.z,
    d = Math.hypot(dx, dy, dz),
    m = cam.matrixWorld.elements;
  return [d >= far ? 0 : (1 - d / far) ** 2, d < 0.5 ? 0 : ((dx * m[0] + dy * m[1] + dz * m[2]) / d) * Math.min(1, d / 4) * 0.75, d];
}

// Грає звук name. at — точка у світі (без неї звук біля вуха), far — звідки вже не чути, gap — найменша пауза між повторами в мс,
// rate — висота, late — затримка в секундах, dull — далекий звук глухіший,
// pure — точна висота, для нот.
export function snd(name, { at = null, vol = 1, rate = 1, gap = 50, far = 45, late = 0, dull = false, pure = false } = {}) {
  if (!AC || !BANK[name] || voices >= VOICES || document.hidden) return false;
  const now = performance.now();
  if (now - (last.get(name) || -1e9) < gap) return false;
  const mine = own.get(name),
    buf = mine ? mine[(Math.random() * mine.length) | 0] : bufs.get(name + (1 + ((Math.random() * BANK[name]) | 0))),
    [k, side, d] = place(at, far),
    v = vol * k;
  if (!buf || v < 0.012) return false;
  last.set(name, now);
  try {
    const s = AC.createBufferSource(),
      g = AC.createGain();
    s.buffer = buf;
    s.playbackRate.value = pure ? rate : rate * (0.95 + Math.random() * 0.1);
    g.gain.value = Math.min(1.6, v);
    let end = g;
    if (dull && d > 15) {
      const f = AC.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = Math.max(300, 9000 * Math.exp(-d / 45));
      end = end.connect(f);
    }
    if (side && AC.createStereoPanner) {
      const p = AC.createStereoPanner();
      p.pan.value = side;
      end = end.connect(p);
    }
    s.connect(g);
    end.connect(out);
    voices++;
    s.onended = () => {
      voices--;
      end.disconnect();
    };
    s.start(AC.currentTime + late);
  } catch (e) {
    return false;
  }
  return true;
}

// Чи грав звук за останні ms мілісекунд.
export const played = (name, ms) => performance.now() - (last.get(name) || -1e9) < ms;

/* Безперервні звуки */

let tickAt = 0;

// Кличеться щокадру, поки звук має лунати. Перестали кликати — він стихає сам.
export function hold(key, name, { at = null, vol = 1, rate = 1, far = 26 } = {}) {
  const mine = own.get('loop-' + name),
    buf = mine ? mine[0] : bufs.get('loop-' + name);
  if (!AC || !buf) return;
  const [k, side] = place(at, far),
    v = vol * k;
  let l = loops.get(key);
  if (!l) {
    if (v < 0.01) return;
    const s = AC.createBufferSource(),
      g = AC.createGain(),
      p = AC.createStereoPanner ? AC.createStereoPanner() : null;
    s.buffer = buf;
    s.loop = true;
    s.loopStart = 0.1;
    s.loopEnd = buf.duration - 0.1;
    s.playbackRate.value = rate;
    g.gain.value = 0;
    s.connect(g);
    (p ? g.connect(p) : g).connect(out);
    s.start(0, 0.1 + Math.random() * (buf.duration - 0.2));
    loops.set(key, (l = { s, g, p, v: 0, rate, quiet: 0 }));
  }
  l.live = true;
  l.want = v;
  if (Math.abs(rate - l.rate) > 0.005) l.s.playbackRate.setTargetAtTime((l.rate = rate), AC.currentTime, 0.06);
  if (l.p) l.p.pan.setTargetAtTime(side, AC.currentTime, 0.05);
}

// Наприкінці кадру: стишує те, що більше не тримають.
export function holdEnd(dt) {
  tickAt = performance.now();
  for (const [key, l] of loops) {
    const v = l.live ? l.want : 0;
    l.live = false;
    if (Math.abs(v - l.v) > 0.004 || (!v && l.v)) l.g.gain.setTargetAtTime((l.v = v), AC.currentTime, 0.06);
    l.quiet = v ? 0 : l.quiet + dt;
    if (l.quiet > 0.6) stop(key, l);
  }
}

function stop(key, l) {
  loops.delete(key);
  try {
    l.s.stop();
    (l.p || l.g).disconnect();
  } catch (e) {}
}

// Гру згорнуто або телефон повернули: кадри не малюються, тож гул треба вимкнути тут.
function watchdog() {
  if (performance.now() - tickAt < 600) return;
  for (const [key, l] of loops) stop(key, l);
}

export const audioState = () => ({ files: bufs.size, own: Object.fromEntries([...own].map(([k, v]) => [k, v.length])), voices, loops: [...loops.keys()], last: Object.fromEntries(last), state: AC && AC.state });

// Прослухати звук у меню: петлю — кілька секунд. Каже, чи вийшло.
let trial = null;

export function preview(name) {
  const mine = own.get(name),
    buf = mine ? mine[(Math.random() * mine.length) | 0] : bufs.get(BANK[name] ? name + (1 + ((Math.random() * BANK[name]) | 0)) : name);
  if (!AC || !buf) return false;
  try {
    if (trial) trial.stop();
  } catch (e) {}
  const s = (trial = AC.createBufferSource()),
    g = AC.createGain(),
    t = AC.currentTime;
  s.buffer = buf;
  s.connect(g);
  g.connect(out);
  g.gain.value = 0.8;
  if (name.startsWith('loop-')) {
    s.loop = true;
    s.loopStart = 0.1;
    s.loopEnd = buf.duration - 0.1;
    g.gain.setValueAtTime(0.8, t + 2.6);
    g.gain.linearRampToValueAtTime(0, t + 3);
  }
  s.start(0, s.loop ? 0.1 : 0);
  if (s.loop) s.stop(t + 3);
  return true;
}

/* Готові сполучення */

export const beep1 = (at) => snd('beep', { at, vol: 0.5, far: 50 });

// Наскільки гучніший чи тихіший удар різних матеріалів.
const HEAVY = { hitMetal: 0.8, hitHeavy: 0.9, hitStone: 0.8, hitGlass: 0.6, hitBall: 0.9, spring: 0.7 };

const KINDS = [
  [/скло|скла|вітраж|вітрина/i, 'hitGlass'],
  [/дерево|дошка|ящик|кегля|сани|рампа|доміно|піаніно|багаття|катапульта/i, 'hitWood'],
  [/цегл|бетон|метеорит|мішень/i, 'hitStone'],
  [/бочка|каністра/i, 'hitTin'],
  [/плита|машина|танк|літак|гелікоптер|снігохід|гармата|установка|мегагармата|цар-бомба|руйнівниця|прес|двері|вулкан|знищувач/i, 'hitHeavy'],
  [/метал|ядро|бомба|ракета|міна|турель|робот|магніт|заправка|дрон|вентилятор|конвеєр|ліфт|вітряк|карусель|вогнемет|вежа|кнопка|натискна|ліхтар|роздавач|брухт|тарілка|ховерборд|диско|кільце|генератор/i, 'hitMetal'],
  [/м'яч|м’яч|колесо/i, 'hitBall'],
  [/батут/i, 'spring'],
  [/лялька|собака|курча|пінгвін|кіт|корова|зомбі/i, 'hitBody'],
  [/слайм/i, 'slime'],
  [/сніг|сніж/i, 'stepSnow'],
];

// З чого зроблено предмет — судячи з назви.
export function hitOf(e) {
  if (!e) return 'hitPlank';
  if (!e.hitS) e.hitS = e.glass ? 'hitGlass' : e.plant ? 'hitPlank' : (KINDS.find(([r]) => r.test(e.kind)) || [0, 'hitSoft'])[1];
  return e.hitS;
}

export function hitSnd(ev) {
  if (!AC || !ev.contact) return;
  const v = Math.abs(ev.contact.getImpactVelocityAlongNormal());
  if (v < 1.8) return;
  const e = ev.target.ent,
    n = hitOf(e),
    small = e && e.life ? 0.4 : 1; // уламки й кулі дрібні
  snd(n, { at: ev.target.position, vol: Math.min(1, v / 14) * (HEAVY[n] || 1) * small, rate: ev.target.mass > 60 ? 0.8 : 1, gap: 70 });
}

// Вибух силою power у точці p. Звук долітає не одразу.
export function boomSnd(p, power) {
  const d = cam.position.distanceTo(p),
    late = Math.min(1.5, d / 340),
    far = 90 + power * 90;
  if (power >= 2.5) snd('boomBig', { at: p, vol: 1.3, far, late, dull: true, gap: 60 });
  else if (power >= 0.75) snd('boom', { at: p, vol: 0.7 + power * 0.3, far, late, dull: true, gap: 60, rate: 1.1 - power * 0.12 });
  else snd('boomSmall', { at: p, vol: 0.4 + power * 0.5, far, late, dull: true, gap: 60 });
  if (power >= 1) snd('boomSub', { at: p, vol: Math.min(1.2, power * 0.6), far: far * 1.3, late, gap: 90 });
}

// Портали: 0 і 1 — постріл і відкриття синього чи помаранчевого, 2 — поверхня не підходить, 3 — хтось пройшов, 4 — портал згас.
export function portalSnd(k, at) {
  if (k < 2) {
    snd('portalShot', { vol: 0.7, rate: k ? 0.88 : 1.2 });
    snd('portal', { at, vol: 0.7, rate: k ? 0.85 : 1.15, late: 0.09 });
  } else if (k === 2) {
    snd('portalShot', { vol: 0.5 });
    snd('fail', { vol: 0.5, late: 0.08, gap: 120 });
  } else snd(k === 3 ? 'warp' : 'portalOff', { at, vol: 0.55, gap: 120 });
}

/* Двигун техніки, якою керує гравець */

// Предмет → [звук, висота на холостому ходу]
const ENGINES = { Машина: ['car', 0.62], Танк: ['tank', 0.62], Літак: ['plane', 0.85], Гелікоптер: ['heli', 0.75], Снігохід: ['car', 0.9], Дрон: ['drone', 1.5], Ховерборд: ['drone', 1.1], 'Літаюча тарілка': ['drone', 0.6] };

export const engineOf = (kind) => ENGINES[kind] || (/дрон|нло/i.test(kind) ? ['drone', 1.1] : ['car', 0.7]);

let eng = null;

export function engStart(kind) {
  const [name, rate] = engineOf(kind || '');
  eng = { name, rate, f0: 0 };
  snd(name === 'drone' ? 'powerUp' : 'engineStart', { vol: 0.5 });
}

export function engStop() {
  eng = null;
}

export function engSet(fq, v) {
  if (!eng) return;
  if (!eng.f0) eng.f0 = fq || 1;
  hold('eng', eng.name, { vol: Math.min(0.6, v * 8), rate: Math.max(0.3, Math.min(3, eng.rate * Math.pow(fq / eng.f0, 0.75))) });
}
