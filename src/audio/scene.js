// Озвучує світ: стежить за предметами, кроками й погодою. Тому чути й те, що роблять друзі в кімнаті.
import { S } from '../core/state.js';
import { $, toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { ents } from '../entities/core.js';
import { walk } from '../game/walk.js';
import { portals } from '../game/portals.js';
import { cam, sun } from '../render/renderer.js';
import { iceAt, snowAt } from '../world/snow.js';
import { ground } from '../world/terrain.js';
import { audioInit, audioOn, engineOf, hitOf, hold, holdEnd, onAudio, played, setOwn, snd } from './audio.js';
import { musicSleep, musicTick, setTracks } from './music.js';
import { TRACKS, openFiles, readPack, wipePack, writePack } from './pack.js';

const posOf = (e) => e.parts[0].body.position;

/* Предмети */

const VOICE = { Собака: 'dog', Курча: 'chick', Пінгвін: 'penguin', Робот: 'robot', Слайм: 'slime', Сніговик: 'laugh' };

// Гул приладів поруч: [звук, гучність, висота, звідки не чути, коли працює]
const HUM = {
  Вентилятор: ['fan', 0.5, 1, 18],
  Магніт: ['hum', 0.4, 0.8, 16],
  'Чорна діра': ['hole', 0.5, 0.6, 30],
  Торнадо: ['wind', 1.5, 1.7, 60],
  Ліфт: ['lift', 0.3, 0.8, 16],
  Конвеєр: ['belt', 0.3, 1, 14, () => true],
  'Антигравітаційна зона': ['field', 0.35, 0.7, 16],
  'Снігова гармата': ['fan', 0.7, 1.5, 24],
  Лава: ['lava', 0.6, 0.8, 18, () => true],
  Басейн: ['water', 0.16, 0.9, 12, () => true],
  Заправка: ['pump', 0.4, 1, 16, (e) => e.hoseT > 0],
  Гравібомба: ['hole', 0.8, 1.2, 40, (e) => e.gst === 2],
};

const frozenOf = (e) => {
  let n = 0;
  for (const p of e.parts) if (p.frozen) n++;
  return n;
};

const look = (e) => ({
  on: e.on,
  thr: e.thrOn,
  follow: e.follow,
  rev: e.rev,
  nograv: !!e.nograv,
  paint: e.paint || 0,
  ice: frozenOf(e),
  fire: e.fire || 0,
  fuse: e.fuse != null,
  lit: !!e.lit,
  gst: e.gst || 0,
  arm: e.armT > 0,
});

const seen = new Map();
let booted = false; // що стояло до ввімкнення звуку, мовчить

// Блок звучить тим, з чого зроблений: ставиться глухим кроком, ламається хрустом.
function blockSnd(e, at, broke) {
  const m = hitOf(e);
  if (broke && m === 'hitGlass') return snd('glassBreak', { at, vol: 0.8 });
  snd(STEP[m] || 'stepWood', { at, vol: 1, rate: 0.8 });
  if (broke) snd(m === 'hitStone' || m === 'hitMetal' ? 'mine' : 'dig', { at, vol: 0.7 });
  else snd('dig', { at, vol: 0.35, rate: 0.8 });
}

function born(e) {
  // Скло розбилося в друга: до нас долітають лише уламки.
  if (e.remote && e.kind === 'Уламок скла') snd('glassBreak', { at: posOf(e), vol: 0.85, gap: 250 });
  if (!e.sid || !e.parts.length) return;
  const at = posOf(e);
  if (e.balloon) snd('inflate', { at, vol: 0.5 });
  else if (e.plant) snd('leaf', { at, vol: 0.7 });
  else if (e.block) blockSnd(e, at, false);
  else if (VOICE[e.kind]) snd(VOICE[e.kind], { at, vol: 0.6 });
  else snd('spawn', { at, vol: 0.6, gap: 90 });
}

function gone(e, w) {
  if (!e.sid || e.quiet) return; // quiet — про зникнення вже подбав інший звук
  if (['boom', 'boomBig', 'boomSmall', 'pop', 'glassBreak', 'slime'].some((n) => played(n, 250))) return;
  if (e.block) blockSnd(e, w.at, true);
  else if (e.open) snd('gift', { at: w.at, vol: 0.8 });
  else if (e.balloon && e.remote) snd('pop', { at: w.at, vol: 0.9 });
  else snd('remove', { at: w.at, vol: 0.5, gap: 120 });
}

function changed(e, a, b) {
  const at = posOf(e);
  if (a.on !== b.on && a.on !== undefined) snd(b.on ? 'switchOn' : 'switchOff', { at, vol: 0.8 });
  if (!!a.thr !== !!b.thr) snd(b.thr ? 'ignite' : 'switchOff', { at, vol: 0.7 });
  if (a.rev !== b.rev) snd('switchOn', { at, vol: 0.8 });
  if (a.follow !== b.follow) snd('robot', { at, vol: 0.7 });
  if (a.nograv !== b.nograv) snd(b.nograv ? 'powerUp' : 'powerDown', { at, vol: 0.6 });
  // Згорілий предмет чорніє сам, без балончика.
  if (a.paint !== b.paint && !e.burnt) snd('spray', { at, vol: 0.6 });
  if (!e.plant && b.ice > a.ice) snd('freeze', { at, vol: 0.45, gap: 120 });
  if (!e.plant && b.ice < a.ice) snd('freeze', { at, vol: 0.25, rate: 1.6, gap: 120 });
  if (b.fire > 0 && !(a.fire > 0)) snd('ignite', { at, vol: 0.7, gap: 120 });
  if (a.fire > 0.3 && !(b.fire > 0)) snd('fizz', { at, vol: 0.7, gap: 150 });
  if (b.fuse && !a.fuse) {
    snd('pin', { at, vol: 0.6 });
    snd('hiss', { at, vol: 0.6 });
  }
  if (b.lit && !a.lit) snd('rocket', { at, vol: 0.8, far: 70 });
  if (b.gst !== a.gst && b.gst) snd(b.gst === 1 ? 'pin' : 'powerUp', { at, vol: 0.7 });
  if (a.arm && !b.arm) snd('link', { at, vol: 0.5 });
}

const near = new Map(); // звук → [гучність на слух, предмет, налаштування]

function offer(name, e, vol, rate, far) {
  const d = cam.position.distanceTo(posOf(e));
  if (d >= far) return;
  const v = vol * (1 - d / far) ** 2,
    was = near.get(name);
  if (!was || was.v < v) near.set(name, { v, e, vol, rate, far });
}

function hums(e) {
  const h = HUM[e.kind];
  if (h && (h[4] ? h[4](e) : e.on)) offer(h[0], e, h[1], h[2], h[3]);
  if (e.fire > 0) offer('fire', e, 0.6, 1, 22);
  if (e.fuse != null) offer('fuse', e, 0.35, 1, 18);
  if (e.lit && e.fuel > 0) offer('jet', e, 0.8, 1.1, 60);
  if (e.thrOn) offer('jet', e, 0.6, 1, 40);
  // Техніка, якою кермує друг, і дрон чи гелікоптер, що висить сам.
  if (e === S.ctl) return;
  const v = e.parts[0].body.velocity,
    fast = Math.hypot(v.x, v.y, v.z);
  if ((e.kind === 'Дрон' || e.kind === 'Гелікоптер') && e.on) offer(engineOf(e.kind)[0], e, 0.4, engineOf(e.kind)[1] * (1 + fast * 0.02), 40);
  else if (e.vehicle && e.remote && fast > 1.5 && !/сани|льодянка/i.test(e.kind)) offer(engineOf(e.kind)[0], e, 0.6, engineOf(e.kind)[1] * (1 + fast * 0.05), 50);
}

function things() {
  const boot = !booted;
  booted = true;
  for (const [e, w] of seen)
    if (e.dead) {
      seen.delete(e);
      gone(e, w);
    }
  near.clear();
  for (const e of ents) {
    if (e.dead || !e.parts.length) continue;
    const now = look(e),
      w = seen.get(e),
      p = posOf(e);
    if (w) {
      changed(e, w.st, now);
      w.st = now;
      w.at.x = p.x;
      w.at.y = p.y;
      w.at.z = p.z;
    } else {
      seen.set(e, { st: now, at: { x: p.x, y: p.y, z: p.z } });
      if (!boot) {
        born(e);
        if (now.lit) snd('rocket', { at: p, vol: 0.8, far: 70 });
        if (now.fuse && e.remote) snd('pin', { at: p, vol: 0.8 });
      }
    }
    hums(e);
  }
  for (const [name, o] of near) hold('near-' + name, name, { at: posOf(o.e), vol: o.vol, rate: o.rate, far: o.far });
}

// Відкритий портал тихо гуде, коли стоїш поруч.
const heard = new WeakSet();

function portalHum() {
  let best = null,
    d = 9;
  for (const P of portals.values()) {
    if (P.own !== 'me' && !heard.has(P)) {
      heard.add(P);
      snd('portal', { at: P.pos, vol: 0.7, rate: P.c ? 0.85 : 1.15 }); // відкрив друг
    }
    const l = cam.position.distanceTo(P.pos);
    if (l < d) {
      d = l;
      best = P;
    }
  }
  if (best) hold('portal', 'portal', { at: best.pos, vol: 0.4, rate: best.c ? 0.9 : 1.1, far: 9 });
}

/* Кроки */

let path = 0,
  air = 0,
  fall = 0,
  wet = false;

const STEP = { hitWood: 'stepWood', hitPlank: 'stepWood', hitMetal: 'stepMetal', hitHeavy: 'stepMetal', hitTin: 'stepMetal', hitStone: 'stepStone', hitGlass: 'stepStone', stepSnow: 'stepSnow' };

function underfoot(b) {
  const e = walk.on && walk.on.ent,
    g = ground(b.position.x, b.position.z);
  if (e) return STEP[hitOf(e)] || 'stepWood';
  if (b.position.y - 0.4 - g > 0.3 + snowAt(b.position.x, b.position.z)) return 'stepStone';
  if (iceAt(b.position.x, b.position.z) > 0.5) return 'stepStone';
  return snowAt(b.position.x, b.position.z) > 0.04 ? 'stepSnow' : 'stepGrass';
}

function steps(dt) {
  if (!walk || S.ctl) {
    air = fall = path = 0;
    return;
  }
  const b = walk.b,
    v = b.velocity,
    sp = Math.hypot(v.x, v.z),
    inWater = performance.now() - (walk.wet || 0) < 200;
  if (inWater !== wet) {
    wet = inWater;
    snd('splash', { vol: wet ? 0.7 : 0.35, gap: 400 });
  }
  if (walk.gT > 0) {
    const name = wet ? 'stepWater' : underfoot(b);
    if (air > 0.25 && fall > 2) {
      snd('land', { vol: Math.min(1, fall / 12) });
      snd(name, { vol: 0.6 });
      path = 0;
    }
    air = fall = 0;
    path += sp * dt;
    if (path > (sp > 7 ? 2.5 : 1.9)) {
      path = 0;
      snd(name, { vol: sp > 7 ? 0.6 : 0.42, gap: 140 });
    }
    if (sp < 0.4) path = 1.2; // перший крок чути одразу
  } else {
    air += dt;
    fall = Math.abs(v.y);
  }
}

/* Погода */

let bird = 6;

function weather(dt) {
  const rain = SET.weather === 1,
    snow = SET.weather === 2,
    w = Math.min(1, (SET.wind || 0) / 20) * 0.7 + (snow ? 0.12 : 0) + (rain ? 0.08 : 0);
  if (rain) hold('rain', 'rain', { vol: 0.45 });
  if (w > 0.02) hold('wind', 'wind', { vol: w, rate: 0.8 + w * 0.5 });
  bird -= dt;
  if (bird > 0) return;
  bird = 7 + Math.random() * 16;
  if (rain || snow || sun.intensity < 1 || snowAt(cam.position.x, cam.position.z) > 0.05) return;
  const a = Math.random() * 6.28;
  snd('bird', { at: { x: cam.position.x + Math.cos(a) * 14, y: cam.position.y + 5, z: cam.position.z + Math.sin(a) * 14 }, vol: 0.35 });
}

// Занос: машина ковзає боком.
function skid() {
  const e = S.ctl;
  if (!e || e.kind !== 'Машина' || !(e.gT > 0)) return;
  const b = e.parts[0].body,
    q = b.quaternion,
    v = b.velocity,
    side = Math.abs(v.x * (1 - 2 * (q.y * q.y + q.z * q.z)) + v.y * 2 * (q.x * q.y + q.w * q.z) + v.z * 2 * (q.x * q.z - q.w * q.y));
  if (side > 4.5) snd('skid', { vol: Math.min(0.6, side / 18), gap: 700 });
}

// Щокадру після фізики.
export function soundTick(dt) {
  if (!audioOn()) return;
  things();
  portalHum();
  steps(dt);
  skid();
  weather(dt);
  holdEnd(dt);
  musicTick(dt);
}

/* Інтерфейс */

const BAD = /^(Забагато|Тут |Торкнись|Хоча б|Це той самий|Цей предмет не|Кріплення з|Зварювати можна|Вісь ставиться|Помилка|Не вдалося|Потрібні|Каністра порожня|На мапі немає|Нічого|Паливо скінчилося|Плагін: |Порожн|До цього предмета)/;

// Свій набір звуків: ставить list і повертає файли, які не вдалося прочитати.
async function usePack(list) {
  const bad = await setOwn(list.filter(([n]) => !TRACKS.includes(n)));
  setTracks(list.filter(([n]) => TRACKS.includes(n)));
  return bad;
}

function packUi(list) {
  const mus = list.filter(([n]) => TRACKS.includes(n)).length,
    n = list.length - mus;
  $('#packInfo').textContent = list.length ? `Зараз грає твій набір: звуків ${n}, мелодій ${mus}.` : 'Зараз грають стандартні звуки.';
  $('#bPackOff').style.display = list.length ? '' : 'none';
}

function initPack() {
  let list = [];
  const back = readPack()
    .then((l) => packUi((list = l)))
    .catch(() => packUi([]));
  onAudio(() => back.then(() => list.length && usePack(list)));
  $('#bPack').onclick = () => $('#fPack').click();
  $('#fPack').onchange = async (ev) => {
    const files = [...ev.target.files];
    ev.target.value = '';
    if (!files.length) return;
    audioInit();
    toast('Читаю набір…');
    let got;
    try {
      got = await openFiles(files);
    } catch (e) {
      toast(e.message === 'size' ? 'Набір завеликий: можна до 150 МБ' : 'Не вдалося прочитати файл. Потрібен zip або звуки MP3, OGG, WAV');
      return;
    }
    if (!got.list.length) return toast('Не вдалося знайти звуків із відомими назвами, наприклад jump.ogg чи music-day.mp3');
    // Новий файл замінює старий з тією самою назвою, решта набору лишається.
    const old = list,
      merge = (add) => {
        const names = new Set(add.map(([n]) => n));
        return [...old.filter(([n]) => !names.has(n)), ...add];
      };
    list = merge(got.list);
    const broken = await usePack(list),
      bad = broken.size;
    // Зіпсовані файли відкидаємо, а на їхнє місце вертаємо те, що було.
    if (bad) await usePack((list = merge(got.list.filter(([, b]) => !broken.has(b)))));
    if (bad === got.list.length) return toast('Не вдалося прочитати ці звуки: файли зіпсовані або браузер не знає такого формату');
    packUi(list);
    let kept = true;
    try {
      await writePack(list);
    } catch (e) {
      kept = false;
    }
    toast(`Набір увімкнено, файлів: ${got.list.length - bad}` + (bad ? `, не прочиталося: ${bad}` : '') + (kept ? '' : '. Браузер не зберіг його: після оновлення сторінки вибери знову'));
  };
  $('#bPackOff').onclick = async () => {
    list = [];
    packUi(list);
    if (audioOn()) await usePack(list);
    await wipePack().catch(() => {});
    toast('Стандартні звуки повернуто');
  };
  document.addEventListener('visibilitychange', musicSleep);
}

export function initSound() {
  initPack();
  addEventListener('pointerdown', audioInit, true);
  toast.hook = (t) => {
    if (BAD.test(t)) snd('no', { vol: 0.4, gap: 200 });
    else if (/^(Збережено|Слот \d+ завантажено|Сцену завантажено|Місія: )/.test(t)) snd('ok', { vol: 0.5 });
  };
  addEventListener(
    'click',
    (ev) => {
      const b = ev.target.closest && ev.target.closest('button,.it,.chk,select');
      if (b && !b.closest('#hot,#dbar') && b !== $('#bInv') && b !== $('#bMenu')) snd('click', { vol: 0.35 });
    },
    true,
  );
}
