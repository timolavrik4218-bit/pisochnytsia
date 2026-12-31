// Розділи меню: рух, прилади, час, фізика, місця, готові сцени, досягнення.
import { snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { LIMITS, maxEnts } from '../entities/core.js';
import { chuteKey, dash, jumpSet, toggleThird, walkSet } from '../game/moves.js';
import { ACH, STATS, done, doneCount, forget, stat } from '../game/progress.js';
import { SCENES, buildScene } from '../game/scenes.js';
import { setPhys } from '../physics/world.js';
import { auroraOn } from '../render/aurora.js';
import { setFog } from '../render/weather.js';
import { CROSS, CROSS_CN, applyCross, applyOverlay, goMark, marks, photo, setMark } from './overlay.js';
import { RANGES2, initMore, renderMore } from './more-menu.js';
import { closeSheets, pillRow, twice } from './panels.js';
import { initView } from './view.js';

const OFF_ON = ['Вимкнено', 'Увімкнено'];

const comma = (n, d = 1) => n.toFixed(d).replace('.', ',');

// Повзунки: [номер поля, ключ, звичайне значення, [від, до, крок], підпис, що зробити]
const RANGES = [
  ['Jump', 'jumpK', 1, [0.5, 10, 0.5], (v) => comma(v) + '×', () => {}, jumpSet],
  ['Walk', 'walkK', 1, [0.5, 5, 0.1], (v) => comma(v) + '×', () => {}, walkSet],
  ['Bounce', 'bounce', 15, [0, 100, 5], (v) => v + '%', setPhys],
  ['Fric', 'fric', 100, [0, 300, 10], (v) => (v ? v + '%' : 'ковзко'), setPhys],
  ['Boom', 'boom', 1, [0.2, 3, 0.1], (v) => comma(v) + '×', () => {}],
  ['Fogk', 'fogK', 0, [0, 90, 5], (v) => (v ? v + '%' : 'звичайний'), setFog],
  ...RANGES2,
];

function renderRanges() {
  for (const [id, key, def, [min, max, step], say, , get] of RANGES) {
    const el = $('#s' + id),
      v = get ? get() : Number.isFinite(SET[key]) ? SET[key] : def;
    Object.assign(el, { min, max, step });
    el.value = v;
    $('#o' + id).textContent = say(+v);
  }
}

const onoff = (id, key, def, say, after) => {
  const cur = SET[key] === undefined ? def : !!SET[key];
  pillRow(id, OFF_ON, cur ? 1 : 0, (i) => {
    SET[key] = i === 1;
    saveSet();
    if (after) after();
    renderExtras();
    toast(say[i]);
  });
};

function renderMarks() {
  const el = $('#marks');
  el.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const r = document.createElement('div'),
      t = document.createElement('span'),
      a = document.createElement('button'),
      b = document.createElement('button');
    r.className = 'sv';
    t.textContent = `Місце ${i + 1} · ` + (marks[i] ? `X ${Math.round(marks[i][0])}, Z ${Math.round(marks[i][2])}` : 'порожньо');
    a.className = b.className = 'pill';
    a.textContent = 'Запам’ятати тут';
    a.onclick = () => {
      setMark(i);
      renderMarks();
    };
    b.textContent = 'Перенестися';
    b.disabled = !marks[i];
    b.onclick = () => {
      closeSheets();
      goMark(i);
    };
    r.append(t, a, b);
    el.append(r);
  }
}

function renderScenes() {
  const el = $('#scRow');
  el.innerHTML = '';
  SCENES.forEach(([n], i) => {
    const b = document.createElement('button');
    b.className = 'pill';
    b.textContent = n;
    b.onclick = () => {
      if (buildScene(i)) closeSheets();
      snd('spawn', { vol: 0.7 });
    };
    el.append(b);
  });
}

function renderAch() {
  $('#achN').textContent = `Здобуто ${doneCount()} з ${ACH.length}`;
  const el = $('#achList');
  el.innerHTML = '';
  ACH.forEach(([n, how, key, need], i) => {
    const ok = done(i),
      d = document.createElement('div'),
      b = document.createElement('b'),
      s = document.createElement('span'),
      p = document.createElement('i');
    d.className = 'ach' + (ok ? ' on' : '');
    b.textContent = (ok ? '🏆 ' : '') + n;
    s.textContent = how + (ok ? '' : ` · ${Math.floor(Math.min(need, stat(key)))} з ${need}`);
    p.style.width = Math.min(100, ok ? 100 : (stat(key) / need) * 100) + '%';
    d.append(b, s, p);
    el.append(d);
  });
  $('#stats').textContent = STATS.map(([k, n, u]) => n + ': ' + Math.floor(stat(k)).toLocaleString('uk-UA') + u).join(' · ');
}

export function renderExtras() {
  renderRanges();
  onoff('#clRow', 'climb', false, ['Лазіння вимкнено', 'Іди впритул до стіни, щоб лізти вгору']);
  onoff('#paRow', 'para', false, ['Парашут розкриваєш сам', 'Парашут розкриється сам, коли довго падаєш']);
  pillRow('#thRow', ['З очей', 'Збоку'], SET.third ? 1 : 0, (i) => {
    if (!!SET.third !== (i === 1)) toggleThird();
    renderExtras();
  });
  pillRow('#limRow', LIMITS.map(String), LIMITS.indexOf(maxEnts()), (i) => {
    SET.maxe = LIMITS[i];
    saveSet();
    renderExtras();
    toast('До ' + LIMITS[i] + ' предметів' + (i > 2 ? '. Лише для потужного комп’ютера' : i ? '. На слабкому пристрої може лагати' : ''));
  });
  pillRow('#auRow', OFF_ON, auroraOn() ? 1 : 0, (i) => {
    SET.aurora = i === 1;
    saveSet();
    renderExtras();
    toast(i ? 'Сяйво видно ясної ночі' : 'Без полярного сяйва');
  });
  onoff('#miRow', 'mini', false, ['Мінімапу вимкнено', 'Мінімапа вгорі праворуч'], applyOverlay);
  onoff('#huRow', 'hud', false, ['Прилади вимкнено', 'Швидкість, висота й напрям угорі'], applyOverlay);
  pillRow('#crRow', CROSS, SET.cross || 0, (i) => {
    SET.cross = i;
    saveSet();
    applyCross();
    renderExtras();
  });
  pillRow('#ccRow', CROSS_CN, SET.crossC || 0, (i) => {
    SET.crossC = i;
    saveSet();
    applyCross();
    renderExtras();
  });
  renderMarks();
  renderAch();
  renderMore();
}

export function init() {
  for (const [id, key, , , , after] of RANGES)
    $('#s' + id).oninput = (ev) => {
      SET[key] = +ev.target.value;
      saveSet();
      after();
      renderRanges();
    };
  $('#phDef').onclick = () => {
    for (const k of ['bounce', 'fric', 'boom', 'drag', 'gx']) delete SET[k];
    saveSet();
    setPhys();
    renderRanges();
    toast('Фізика знову звичайна');
  };
  $('#bShot').onclick = () => {
    closeSheets();
    photo();
  };
  twice($('#achReset'), 'Точно стерти?', () => {
    forget();
    renderAch();
    toast('Досягнення й статистику стерто');
  });
  $('#qDash').onclick = dash;
  $('#qPara').onclick = chuteKey;
  $('#qView').onclick = toggleThird;
  renderScenes();
  initMore();
  document.addEventListener('ranges', renderRanges);
  initView();
  applyCross();
  applyOverlay();
  setPhys();
}
