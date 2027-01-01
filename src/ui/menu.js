// Меню гри.
import { setVolume, snd, volume } from '../audio/audio.js';
import { JET_MODES, jetMode, setJetMode } from '../game/jetpack.js';
import { PVIEWS, portalView } from '../render/portal-view.js';
import { pc, setInput } from '../core/device.js';
import { EXE } from '../core/exe.js';
import { gpuText } from '../core/gpu.js';
import { S } from '../core/state.js';
import { $, toast } from '../core/dom.js';
import { CAPS, SET, saveSet } from '../core/settings.js';
import { ents } from '../entities/core.js';
import { setFrozen } from '../entities/modifiers.js';
import { enc, readSave, restore, snapshot } from '../game/saves.js';
import { renderMs } from '../missions/missions.js';
import { mpRenderBox } from '../multiplayer/room.js';
import { TOD, setTOD } from '../render/environment.js';
import { setFlash } from '../render/flashlight.js';
import { livingOn, setLiving } from '../render/living.js';
import { FSR, fsrMode } from '../render/fsr.js';
import { refit, setFsr } from '../render/pace.js';
import { PAST, dlssWanted, pastMode, setDlss, setPast } from '../render/past.js';
import { dlssLive, dlssRun, dlssWhy } from '../render/dlss.js';
import { hiQ, setQ } from '../render/quality.js';
import { R, cam } from '../render/renderer.js';
import { ENGINES, engineShown, setEngine } from '../physics/engine.js';
import { BITS, bitsMode, setBits } from '../render/debris.js';
import { FX, RAYS, fxMode, nextFx, raysFit, setFx, setRays } from '../render/screen-fx.js';
import { WXN, setFog, setWeather } from '../render/weather.js';
import { renderPl } from '../plugins/plugins.js';
import { resetHot } from './hotbar.js';
import { closeSheets, pillRow, toggle, twice } from './panels.js';
import { refreshPointer } from './pointer.js';
import { CHUNK, GRASS_VIEWS, VIEWS, grassChunks, viewChunks } from '../world/view.js';
import { forestMode, regrowForest, setForest } from '../world/forest.js';
import { GRASS, grassMode, grassVal, setGrass, setGrassVal } from '../world/grass.js';
import { gravG, setGravG } from '../world/gravity.js';
import { setMap } from '../world/map.js';
import { SNOW, setSnow, setSnowMax, snowMax } from '../world/snow.js';
import { mpEmit } from '../multiplayer/room.js';
import { ownColor, setOwn } from './color.js';
import { choosePaint } from './build-bar.js';
import { renderExtras } from './extras.js';
import { TEMPO, TEMPO_N, setTempo, tempo } from '../game/tempo.js';

function renderInput() {
  pillRow('#inRow', ['Автоматично', 'ПК', 'Сенсорне'], SET.input || 0, (i) => {
    setInput(i);
    refreshPointer();
    renderInput();
    toast(['Керування: автоматично', 'Режим ПК: миша й клавіатура', 'Сенсорне керування'][i]);
  });
}

export function renderFl() {
  pillRow('#flRow', ['Вимкнено', 'Увімкнено'], SET.flash ? 1 : 0, (i) => {
    setFlash(i === 1);
    toast(i ? 'Ліхтарик увімкнено' : 'Ліхтарик вимкнено');
  });
}

export function renderTOD() {
  pillRow('#todRow', TOD.map((t) => t.n).concat('Цикл (4 хв)'), SET.tod, (i) => {
    setTOD(i);
    toast(i < 4 ? TOD[i].n : 'Автоматична зміна дня й ночі');
  });
}

export function renderMap() {
  pillRow('#mapRow', ['Полігон', 'Чисте поле'], SET.map ? 1 : 0, (i) => {
    setMap(i === 1);
    toast(i ? 'Чисте поле — зручно будувати' : 'Полігон');
  });
}

const chunkWord = (n) => n + (n % 10 === 1 ? ' чанк' : n % 10 > 1 && n % 10 < 5 ? ' чанки' : ' чанків');

function renderGrass() {
  pillRow('#gvRow', GRASS_VIEWS.map(chunkWord), GRASS_VIEWS.indexOf(grassChunks()), (i) => {
    const n = GRASS_VIEWS[i];
    SET.gview = n;
    saveSet();
    renderGrass();
    toast(
      n > viewChunks()
        ? 'Трава на ' + n * CHUNK + ' м, але туман ховає все за ' + viewChunks() * CHUNK + ' м. Збільш дальність прогрузки у «Вигляд»'
        : n > 1 ? 'Траву видно на ' + n * CHUNK + ' м' : 'Трава лише поруч',
    );
  });
  pillRow('#grRow', ['Густа', 'Рідка', 'Без стебел'], grassMode(), (i) => {
    setGrass(i);
    renderGrass();
    toast(['Густа трава', 'Рідка трава: гра працює швидше', 'Лише земля, без стебел'][i]);
  });
  for (const k in GRASS) {
    const id = k[0].toUpperCase() + k[1],
      s = $('#s' + id);
    Object.assign(s, { min: GRASS[k].min, max: GRASS[k].max, step: GRASS[k].step });
    s.value = grassVal(k);
    $('#o' + id).textContent = grassVal(k) + (k === 'gh' ? ' см' : '%');
  }
}

export function renderForest() {
  pillRow('#foRow', ['Багато', 'Мало', 'Без дерев'], forestMode(), (i) => {
    setForest(i);
    renderForest();
    toast(['Багато дерев і кущів', 'Дерев і кущів менше', 'Дерева й кущі прибрано'][i]);
  });
}

function renderView() {
  pillRow('#vwRow', VIEWS.map(chunkWord), VIEWS.indexOf(viewChunks()), (i) => {
    SET.view = VIEWS[i];
    saveSet();
    setFog();
    renderView();
    toast('Видно на ' + VIEWS[i] * CHUNK + ' м' + (VIEWS[i] > 10 && !pc() ? '. На телефоні може лагати' : ''));
  });
}

export function renderFx() {
  pillRow('#fxRow', FX, fxMode(), setFx);
}

// Ray tracing є лише в exe: на сайті й телефоні замість кнопок пишемо, де його шукати.
function renderRays() {
  const fit = raysFit();
  if (fit)
    pillRow('#rtRow', RAYS, SET.rays || 0, (i) => {
      setRays(i);
      refit();
      renderRays();
      renderFsr();
    });
  $('#rtHint').textContent =
    'Відеокарта простежує шлях променів світла: звідси м’які тіні, відбиття всього довкола, світло від стін і предметів. ' +
    (fit
      ? 'Потрібна потужна відеокарта; щоб FPS не падав, гра сама вмикає збільшення кадру (нижче). Уперше готується до пів хвилини.'
      : EXE
        ? 'Ця відеокарта його не підтримує.'
        : 'Працює лише у версії для Windows (exe), вмикається там у цьому самому меню.');
}

function renderEngine() {
  pillRow('#pxRow', ENGINES, engineShown(), (i) => {
    setEngine(i).then(renderEngine);
    renderEngine();
  });
  $('#pxBits').style.display = engineShown() ? '' : 'none';
  pillRow('#pxBitRow', BITS, bitsMode(), (i) => {
    setBits(i);
    renderEngine();
  });
}

// DLSS працює лише в exe: модулю NVIDIA потрібен доступ до відеокарти, якого браузер не дає.
function renderDlss() {
  const on = dlssWanted(),
    run = dlssRun(),
    about = 'Сцена малюється меншою, а нейромережа NVIDIA добудовує повний кадр, тож FPS вищий. Потрібна відеокарта GeForce RTX. ';
  let now = about;
  if (EXE) {
    pillRow('#dlssRow', ['Вимкнено', 'Увімкнено'], on ? 1 : 0, (i) => {
      setDlss(!!i);
      EXE.set({ dlss: !!i });
      // З повним розміром кадру добудовувати нічого.
      if (i && !fsrMode()) setFsr(2);
      refit();
      renderFsr();
    });
    if (on && !run) {
      const b = document.createElement('button');
      b.className = 'pill';
      b.textContent = 'Перезапустити гру';
      b.onclick = () => EXE.set({ dlss: true }).then(() => EXE.restart());
      $('#dlssRow').append(b);
    }
    if (on && EXE.fell) now += 'Минулого разу гра з DLSS закрилася зненацька, тому зараз він не працює. Щоб спробувати ще раз, перезапусти гру цією кнопкою.';
    else if (on && !run) now += 'Щоб DLSS запрацював, перезапусти гру.';
    else if (on && !fsrMode()) now += 'Зараз він чекає: вибери розмір кадру нижче.';
    else if (on && dlssLive()) now += 'Зараз працює. Розмір кадру вибирай нижче.';
    else if (on && dlssWhy()) now += 'Зараз не працює: ' + dlssWhy() + '. Кадр збільшує сама гра.';
    else if (on) now += 'Запускається…';
    now += ' © NVIDIA Corporation. NVIDIA, DLSS і GeForce RTX — торгові марки NVIDIA Corporation.';
  } else now += 'Працює лише у версії для Windows (exe), вмикається там у цьому самому меню.';
  $('#dlssHint').textContent = now.replace(/  +/g, ' ');
}

function renderFsr() {
  pillRow('#fsrRow', FSR, fsrMode(), (i) => {
    setFsr(i);
    renderFsr();
  });
  renderDlss();
  $('#pastBox').style.display = fsrMode() && !dlssWanted() ? '' : 'none';
  pillRow('#pastRow', PAST, pastMode(), (i) => {
    setPast(i);
    renderFsr();
  });
}

// На сайті частотою екрана керує браузер, а exe вміє віддавати кадри екрану одразу.
const VRR = EXE
  ? 'Екран показує кадр одразу, щойно той готовий: без розривів і смикання. Потрібен монітор із G-Sync або FreeSync, увімкнений у налаштуваннях відеокарти. Починає діяти після перезапуску гри.'
  : 'Кадри йдуть рівно, в такт екрану, тож рух плавніший. Справжній G-Sync або FreeSync вмикає версія для Windows (exe): у браузері частотою екрана керує він сам.';

function renderVrr() {
  const on = SET.vrr ? 1 : 0;
  pillRow('#vrrRow', ['Вимкнено', 'Увімкнено'], on, (i) => {
    SET.vrr = i;
    saveSet();
    if (EXE) EXE.set({ vrr: !!i });
    renderVrr();
  });
  if (EXE && !!on !== EXE.vrr) {
    const b = document.createElement('button');
    b.className = 'pill';
    b.textContent = 'Перезапустити гру';
    b.onclick = () => EXE.restart();
    $('#vrrRow').append(b);
  }
  $('#vrrHint').textContent = VRR;
}

function renderLiving() {
  pillRow('#lvRow', ['Живі', 'Звичайні'], livingOn() ? 0 : 1, (i) => {
    setLiving(i === 0);
    renderLiving();
    toast(i ? 'Небо, вода й лава звичайні' : 'Хмари пливуть, вода й лава рухаються');
  });
}

function renderJet() {
  pillRow('#jetRow', JET_MODES, jetMode(), (i) => {
    setJetMode(i);
    renderJet();
  });
}

function renderPv() {
  pillRow('#pvRow', PVIEWS, portalView(), (i) => {
    SET.pview = i;
    saveSet();
    renderPv();
  });
}

export function renderTS() {
  pillRow('#tsRow', TEMPO_N, TEMPO.indexOf(tempo()), (i) => {
    setTempo(i);
    renderTS();
  });
}

export function applyView() {
  cam.fov = SET.fov;
  cam.updateProjectionMatrix();
  $('#fps').style.display = 'block';
}

function syncSet() {
  $('#sSens').value = SET.sens;
  $('#oSens').textContent = (+SET.sens).toFixed(1);
  const v = Math.round(volume() * 100);
  $('#sVol').value = v;
  $('#oVol').textContent = v ? v + '%' : 'тихо';
  $('#sMus').value = SET.mus ?? 40;
  $('#oMus').textContent = (SET.mus ?? 40) ? (SET.mus ?? 40) + '%' : 'тихо';
  $('#sFov').value = SET.fov;
  $('#oFov').textContent = SET.fov + '°';
  $('#sFps').checked = !!SET.fps;
}

function renderSaves() {
  const el = $('#saves');
  el.innerHTML = '';
  for (let i = 1; i <= 3; i++) {
    const sv = readSave(i);
    const r = document.createElement('div');
    r.className = 'sv';
    const t = document.createElement('span');
    const st = document.createElement('strong');
    st.textContent = 'Слот ' + i;
    t.append(
      st,
      document.createTextNode(
        ' · ' +
          (sv
            ? new Date(sv.t).toLocaleString('uk-UA', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }) +
              ', предметів: ' +
              sv.e.length
            : 'порожньо'),
      ),
    );
    const bs = document.createElement('button');
    bs.className = 'pill';
    bs.textContent = 'Зберегти';
    const save = () => {
      try {
        localStorage.setItem('pis_save_' + i, JSON.stringify(snapshot(true)));
        toast('Збережено в слот ' + i);
        renderSaves();
      } catch (e) {
        toast('Не вдалося зберегти: браузер не дав доступу до пам’яті');
      }
    };
    // Зайнятий слот перезаписується лише після другого натискання.
    if (sv) twice(bs, 'Перезаписати?', save);
    else bs.onclick = save;
    const bl = document.createElement('button');
    bl.className = 'pill';
    bl.textContent = 'Завантажити';
    bl.disabled = !sv;
    bl.onclick = () => {
      if (sv) {
        restore(sv);
        closeSheets();
        toast('Слот ' + i + ' завантажено');
      }
    };
    r.append(t, bs, bl);
    el.append(r);
  }
}

const GR = [
  ['Земля', 1],
  ['Місяць', 0.17],
  ['Марс', 0.38],
  ['Юпітер', 2.5],
  ['Невагомість', 0],
  ['Догори', -1],
];

export function renderGrav() {
  pillRow(
    '#gravRow',
    GR.map((g) => g[0]),
    GR.findIndex((g) => Math.abs(g[1] - gravG) < 0.001),
    (i) => {
      setGravG(GR[i][1]);
      toast('Сила тяжіння: ' + GR[i][0] + ' (' + GR[i][1] + ' g)');
    },
  );
  $('#sGrav').value = gravG;
  $('#oGrav').textContent = gravG.toFixed(2) + ' g';
}

export function renderWX() {
  pillRow('#wxRow', WXN, SET.weather || 0, (i) => {
    setWeather(i);
    toast('Погода: ' + WXN[i]);
  });
  $('#sWind').value = SET.wind || 0;
  $('#oWind').textContent = (SET.wind || 0) + ' м/с';
  Object.assign($('#sSnow'), { min: SNOW.min, max: SNOW.max, step: SNOW.step });
  $('#sSnow').value = snowMax();
  $('#oSnow').textContent = snowMax() + ' см';
  $('#sCol').value = ownColor();
}

function renderCap() {
  pillRow('#capRow', CAPS.map((n) => (n ? String(n) : 'Необмежено')), CAPS.indexOf(SET.cap), (i) => {
    SET.cap = CAPS[i];
    saveSet();
    renderCap();
  });
}

export function renderQ() {
  $('#gpuHint').textContent = gpuText(R.getContext()) || 'Браузер не каже, яка відеокарта малює гру.';
  const r = $('#qRow');
  r.innerHTML = '';
  for (const [n, v] of [
    ['Висока', true],
    ['Низька', false],
  ]) {
    const b = document.createElement('button');
    b.className = 'pill' + (v === hiQ ? ' on' : '');
    b.textContent = n;
    b.onclick = () => setQ(v);
    r.append(b);
  }
}

// Розділ меню; відкритий розділ лишається тим самим до перезапуску.
function showTab(n) {
  for (const s of document.querySelectorAll('#mPane section')) s.hidden = s.dataset.tab !== n;
  for (const b of $('#mNav').children) {
    const on = b.textContent === n;
    b.classList.toggle('on', on);
    b.setAttribute('aria-current', on);
  }
  $('#mPane').scrollTop = 0;
}

export function init() {
  $('#bFx').onclick = nextFx;
  $('#bPhoto').onclick = () => {
    closeSheets();
    document.body.classList.add('photo');
    toast('Режим фото. Кнопка вгорі праворуч поверне інтерфейс');
  };
  $('#unphoto').onclick = () => document.body.classList.remove('photo');
  $('#sSens').oninput = (ev) => {
    SET.sens = +ev.target.value;
    saveSet();
    syncSet();
  };
  $('#sVol').oninput = (ev) => {
    setVolume(+ev.target.value);
    saveSet();
    syncSet();
    snd('click', { vol: 0.5, gap: 120 });
  };
  $('#sMus').oninput = (ev) => {
    SET.mus = +ev.target.value;
    saveSet();
    syncSet();
  };
  $('#sFov').oninput = (ev) => {
    SET.fov = +ev.target.value;
    saveSet();
    syncSet();
    applyView();
  };
  $('#sFps').onchange = (ev) => {
    SET.fps = ev.target.checked;
    saveSet();
    applyView();
  };
  $('#sGrav').oninput = (ev) => setGravG(+ev.target.value);
  $('#sWind').oninput = (ev) => {
    SET.wind = +ev.target.value;
    saveSet();
    $('#oWind').textContent = SET.wind + ' м/с';
  };
  $('#sSnow').oninput = (ev) => {
    setSnowMax(+ev.target.value);
    $('#oSnow').textContent = snowMax() + ' см';
  };
  const snowAll = (a) => {
    setSnow(a);
    mpEmit('ev', { i: 3, a });
  };
  $('#snFill').onclick = () => {
    snowAll(snowMax() / 100);
    toast('Усе в снігу');
  };
  $('#snClear').onclick = () => {
    snowAll(0);
    toast('Сніг прибрано');
  };
  $('#sCol').oninput = (ev) => {
    setOwn(ev.target.value);
    choosePaint('own');
  };
  for (const k in GRASS)
    $('#s' + k[0].toUpperCase() + k[1]).oninput = (ev) => {
      setGrassVal(k, +ev.target.value);
      renderGrass();
    };
  $('#grDef').onclick = () => {
    for (const k in GRASS) setGrassVal(k, GRASS[k].def);
    renderGrass();
    toast('Трава знову звичайна');
  };
  $('#foGrow').onclick = () => {
    regrowForest();
    toast('Дерева й кущі знову ростуть');
  };
  $('#aFreeze').onclick = () => {
    let n = 0;
    for (const e of ents)
      for (const p of e.parts)
        if (!p.frozen && p.mass > 0) {
          setFrozen(p, true);
          n++;
        }
    toast('Заморожено частин: ' + n);
  };
  $('#aThaw').onclick = () => {
    for (const e of ents) if (!e.plant) for (const p of e.parts) if (p.frozen) setFrozen(p, false);
    toast('Усе розморожено');
  };
  $('#aFire').onclick = () => {
    let n = 0;
    for (const e of ents)
      if (e.fire > 0) {
        e.fire = 0;
        n++;
      }
    toast(n ? 'Загашено: ' + n : 'Нічого не горить');
  };
  $('#shCopy').onclick = () => {
    const c = enc(snapshot());
    $('#shareCode').value = c;
    try {
      navigator.clipboard.writeText(c).then(
        () => toast('Код сцени скопійовано'),
        () => toast('Скопіюй код із поля вручну'),
      );
    } catch (e) {
      toast('Скопіюй код із поля вручну');
    }
  };
  $('#shLoad').onclick = () => {
    const t = $('#shareCode')
      .value.trim()
      .replace(/^PIS1:/, '');
    if (!t) {
      toast('Встав код сцени в поле');
      return;
    }
    try {
      const sv = JSON.parse(decodeURIComponent(escape(atob(t))));
      restore(sv);
      closeSheets();
      toast('Сцену завантажено');
    } catch (e) {
      toast('Код пошкоджений або неповний');
    }
  };
  $('#score').onclick = () => {
    S.score = 0;
    $('#score').style.display = 'none';
    toast('Очки скинуто');
  };
  $('#bMenu').onclick = () => {
    mpRenderBox();
    renderPl();
    renderInput();
    renderFl();
    renderMs();
    renderMap();
    renderGrass();
    renderForest();
    renderFx();
    renderRays();
    renderFsr();
    renderVrr();
    renderLiving();
    renderSaves();
    renderEngine();
    renderGrav();
    renderWX();
    renderQ();
    renderCap();
    renderView();
    renderTOD();
    renderTS();
    renderExtras();
    renderJet();
    renderPv();
    syncSet();
    toggle('#menuSheet', '#bMenu');
  };
  $('#mClose').onclick = closeSheets;
  $('#hotDef').onclick = resetHot;
  for (const s of document.querySelectorAll('#mPane section')) {
    const b = document.createElement('button');
    b.textContent = s.dataset.tab;
    b.onclick = () => showTab(s.dataset.tab);
    $('#mNav').append(b);
  }
  showTab('Гра разом');
}
