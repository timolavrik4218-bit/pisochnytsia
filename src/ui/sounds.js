// Меню «Звук»: свій набір, призначення файлу кожному звуку, список назв, заводські звуки.
import { audioInit, audioOn, onAudio, preview, setOwn } from '../audio/audio.js';
import { musicSleep, playTrack, setTracks } from '../audio/music.js';
import { GROUPS, isTrack, namesText } from '../audio/names.js';
import { asFiles, openFiles, readPack, wipePack, writePack } from '../audio/pack.js';
import { $, toast } from '../core/dom.js';

let list = [], // [[назва, Blob], …]
  target = null, // якому звуку вибирають файл; null — цілий набір
  busy = false;

const rows = new Map(); // назва → оновити рядок

// Ставить набір і повертає файли, які не вдалося прочитати.
async function use(l) {
  const bad = await setOwn(l.filter(([n]) => !isTrack(n)));
  setTracks(l.filter(([n]) => isTrack(n)));
  return bad;
}

function show() {
  const names = new Set(list.map(([n]) => n)),
    mus = [...names].filter(isTrack).length;
  $('#packInfo').textContent = names.size ? `Своїх звуків: ${names.size - mus}, мелодій: ${mus}. Решта заводські.` : 'Зараз усі звуки заводські.';
  $('#bPackOff').disabled = !names.size;
  for (const f of rows.values()) f();
}

async function save() {
  try {
    await (list.length ? writePack(list) : wipePack());
    return '';
  } catch (e) {
    return '. Браузер не зберіг це: після оновлення сторінки доведеться повторити';
  }
}

// Додає файли: новий замінює старий з тією самою назвою, решта лишається.
async function add(fresh, done) {
  const old = list,
    merge = (l) => {
      const names = new Set(l.map(([n]) => n));
      return [...old.filter(([n]) => !names.has(n)), ...l];
    };
  list = merge(fresh);
  const broken = await use(list),
    bad = broken.size;
  // Зіпсовані файли відкидаємо, а на їхнє місце вертаємо те, що було.
  if (bad) await use((list = merge(fresh.filter(([, b]) => !broken.has(b)))));
  show();
  if (bad === fresh.length) return toast('Не вдалося прочитати ці звуки: файли зіпсовані або браузер не знає такого формату');
  const lost = await save();
  toast(done(fresh.length - bad) + (bad ? `, не прочиталося: ${bad}` : '') + lost);
}

async function picked(files) {
  audioInit();
  if (!audioOn()) return toast('Не вдалося ввімкнути звук у цьому браузері');
  if (target) {
    const [name, title] = target,
      l = asFiles(name, files);
    if (!l) return toast('Не вдалося взяти файл. Потрібні звуки MP3, OGG або WAV до 150 МБ');
    return add(l, () => `«${title}»: твій звук`);
  }
  toast('Читаю набір…');
  let got;
  try {
    got = await openFiles(files);
  } catch (e) {
    return toast(e.message === 'size' ? 'Не вдалося: набір завеликий, можна до 150 МБ' : 'Не вдалося прочитати файл. Потрібен zip або звуки MP3, OGG, WAV');
  }
  if (!got.length) return toast('Не вдалося знайти знайомих назв. Глянь «Список назв» або признач файл звуку вручну');
  return add(got, (n) => `Набір увімкнено, файлів: ${n}`);
}

function choose(t) {
  target = t;
  const f = $('#fPack');
  f.accept = t ? 'audio/*,.mp3,.ogg,.wav,.m4a,.flac,.opus' : '.zip,application/zip,audio/*';
  f.click();
}

/* Призначення кожному звуку */

function row(name, title) {
  const r = document.createElement('div'),
    t = document.createElement('div'),
    code = document.createElement('small'),
    btn = (text, label, fn) => {
      const b = document.createElement('button');
      b.className = 'pill';
      b.textContent = text;
      b.setAttribute('aria-label', label + ': ' + title);
      b.onclick = fn;
      return b;
    },
    play = btn('▶', 'Прослухати', () => {
      audioInit();
      const ok = isTrack(name) ? playTrack(name) : preview(name);
      if (!ok) toast(isTrack(name) ? 'Заводської музики немає: вибери свою' : 'Звук ще завантажується, спробуй за мить');
    }),
    pick = btn('Вибрати', 'Вибрати файл', () => choose([name, title])),
    back = btn('Заводський', 'Повернути заводський', async () => {
      if (busy) return;
      busy = true;
      list = list.filter(([n]) => n !== name);
      if (audioOn()) await use(list);
      show();
      toast(`«${title}»: ` + (isTrack(name) ? 'музику прибрано' : 'заводський звук') + (await save()));
      busy = false;
    });
  r.className = 'snd';
  code.textContent = name;
  t.append(title, code);
  r.append(t, play, pick, back);
  rows.set(name, () => {
    const own = list.filter(([n]) => n === name).length;
    r.classList.toggle('own', !!own);
    code.textContent = name + (own ? (own > 1 ? ` · твоїх варіантів: ${own}` : ' · твій') : '');
    back.style.display = own ? '' : 'none';
    if (isTrack(name)) play.disabled = !own;
  });
  return r;
}

function build() {
  for (const [title, g] of GROUPS) {
    const d = document.createElement('details'),
      s = document.createElement('summary');
    s.textContent = title;
    d.append(s, ...Object.entries(g).map(([n, t]) => row(n, t)));
    $('#sndList').append(d);
  }
}

function download(name, text) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/plain;charset=utf-8' }));
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function initSounds() {
  build();
  show();
  const back = readPack()
    .then((l) => {
      list = l;
      show();
    })
    .catch(() => {});
  onAudio(() => back.then(() => list.length && use(list)));
  $('#bPack').onclick = () => choose(null);
  $('#fPack').onchange = async (ev) => {
    const files = [...ev.target.files];
    ev.target.value = '';
    if (!files.length || busy) return;
    busy = true;
    try {
      await picked(files);
    } finally {
      busy = false;
    }
  };
  $('#bNames').onclick = () => {
    download('nazvy-zvukiv.txt', namesText());
    toast('Список назв збережено у файл nazvy-zvukiv.txt');
  };
  let sure = 0;
  $('#bPackOff').onclick = async () => {
    if (busy) return;
    if (performance.now() - sure > 4000) {
      sure = performance.now();
      return toast('Усі твої звуки приберуться. Натисни ще раз, щоб повернути заводські');
    }
    sure = 0;
    busy = true;
    list = [];
    if (audioOn()) await use(list);
    show();
    toast('Заводські звуки повернуто' + (await save()));
    busy = false;
  };
  document.addEventListener('visibilitychange', musicSleep);
}
