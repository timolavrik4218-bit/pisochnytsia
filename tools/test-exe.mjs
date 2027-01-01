// Перевіряє готовий exe: яка відеокарта малює гру, чи запустився DLSS, скільки FPS у кожному режимі. Робить знімки лише вікна гри.
// Потрібен Node 22 або новіший:  node tools/test-exe.mjs шлях\до\Pisochnytsia.exe [тека для результатів]
// Гра працює з окремою тимчасовою текою, тож збережень і налаштувань гравця тест не чіпає.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const exe = path.resolve(process.argv[2] || ''),
  out = path.resolve(process.argv[3] || 'exe-test'),
  secs = +(process.env.SECS || 6), // скільки секунд міряти кожен режим
  extra = (process.env.FLAGS || '').split(' ').filter(Boolean);

if (!process.argv[2] || !fs.existsSync(exe)) {
  console.error('Вкажи шлях до Pisochnytsia.exe');
  process.exit(1);
}
fs.mkdirSync(out, { recursive: true });
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'pis-test-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = [];
const say = (...a) => {
  const s = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  console.log(s);
  note.push(s);
};

function card() {
  try {
    return execFileSync('nvidia-smi', ['--query-gpu=name,driver_version,utilization.gpu,clocks.gr,power.draw', '--format=csv,noheader'], { encoding: 'utf8', timeout: 5000 }).trim();
  } catch (e) {
    return 'nvidia-smi не відповів';
  }
}

async function launch(conf, port) {
  fs.writeFileSync(path.join(data, 'exe.json'), JSON.stringify(conf));
  const child = spawn(exe, [`--user-data-dir=${data}`, `--remote-debugging-port=${port}`, '--disable-gpu-vsync', '--disable-frame-rate-limit', ...extra], { stdio: 'ignore' });
  let gone = false;
  child.on('exit', () => (gone = true));
  let page = null;
  // Переносний exe спершу розпаковується, тож перший запуск довгий.
  for (let i = 0; i < 240 && !page && !gone; i++) {
    await sleep(500);
    page = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
  }
  if (!page) throw new Error(gone ? 'гра закрилася, не відкривши вікна' : 'вікно гри не відкрилося за 2 хвилини');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = () => j(new Error('немає зв’язку з вікном гри')))));
  const wait = new Map();
  let n = 0;
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    wait.get(d.id)?.(d);
    wait.delete(d.id);
  };
  const send = (method, params = {}) =>
    new Promise((r, j) => {
      const id = ++n,
        t = setTimeout(() => j(new Error(method + ': гра не відповідає')), 60000);
      wait.set(id, (d) => (clearTimeout(t), r(d)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  const ev = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'помилка на сторінці');
    return result?.result?.value;
  };
  const shot = async (name) => {
    const d = await send('Page.captureScreenshot', { format: 'png' });
    if (d.result?.data) fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(d.result.data, 'base64'));
  };
  const close = async () => {
    ev('window.close()').catch(() => {});
    for (let i = 0; i < 40 && !gone; i++) await sleep(250);
    // Закриваємо лише те, що запустили самі.
    if (!gone && process.platform === 'win32') execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
    else if (!gone) child.kill();
    ws.close();
    await sleep(1500);
  };
  for (let i = 0; i < 120; i++) {
    if (await ev('document.readyState === "complete" && !!document.querySelector("canvas") && !document.querySelector("#load")')) break;
    await sleep(500);
  }
  await ev(`window.ERR = []; window.TOASTS = []; new MutationObserver(() => TOASTS.push(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'), { childList: true, characterData: true, subtree: true }); addEventListener('error', (e) => ERR.push(e.message)); addEventListener('unhandledrejection', (e) => ERR.push(String(e.reason)))`);
  return { ev, shot, close };
}

const GFX = `(() => { const q = (s) => document.querySelector(s); if (!q('#menuSheet').classList.contains('on')) q('#bMenu').click();
  [...document.querySelectorAll('#menuSheet button')].find((b) => b.textContent === 'Графіка').click(); })()`;
const SHUT = `document.querySelector('#menuSheet').classList.contains('on') && document.querySelector('#mClose').click()`;
const text = (id) => `document.querySelector('${id}')?.textContent.trim() || ''`;
const pick = (row, name) => `(() => { const b = [...document.querySelectorAll('${row} button')].find((b) => b.textContent === ${JSON.stringify(name)}); if (!b) return false; b.click(); return true; })()`;
const DLSS = `window.pisExe?.dlssState ? pisExe.dlssState() : null`;

async function measure(g, name, { fsr, rays }) {
  await g.ev(GFX);
  const set = [await g.ev(pick('#rtRow', rays ? 'Швидкий' : 'Вимкнено')), await g.ev(pick('#fsrRow', fsr))];
  if (set.includes(false)) say('  увага: у меню немає потрібної кнопки', set);
  await g.ev(SHUT);
  // Ray tracing у кожному запуску готується, найдовше до пів хвилини.
  for (let i = 0; rays && i < 60 && !(await g.ev('TOASTS.some((t) => /Ray tracing увімкнено/.test(t))')); i++) await sleep(1000);
  await sleep(4000);
  const run = g.ev(`new Promise((done) => { const t = []; let a = performance.now(); const end = a + ${secs * 1000};
    requestAnimationFrame(function f(b) { b = performance.now(); t.push(b - a); a = b; b < end ? requestAnimationFrame(f) : done(t); }); })`);
  await sleep((secs * 1000) / 2);
  const gpu = card(),
    t = (await run).slice(1).sort((a, b) => a - b),
    sum = t.reduce((a, b) => a + b, 0),
    s = await g.ev(DLSS);
  say(`${name}: ${((t.length / sum) * 1000).toFixed(0)} FPS, найгірший 1% кадрів ${t[Math.floor(t.length * 0.99)]?.toFixed(1)} мс | ${gpu}` + (s?.frames ? ` | DLSS ${s.from} → ${s.to}, кадрів ${s.frames}, збоїв ${s.bad}` : ''));
  await g.shot(name);
}

async function main() {
  say('Відеокарта NVIDIA:', card());
  const only = process.env.ONLY; // plain або dlss — лише половина перевірки
  for (const dlss of [false, true].filter((d) => !only || d === (only === 'dlss'))) {
    say(dlss ? '\n== DLSS увімкнено ==' : '\n== Без DLSS ==');
    const g = await launch({ dlss }, 9400 + (dlss ? 1 : 0));
    try {
      await g.ev(GFX);
      say('Екран:', await g.ev('innerWidth + "x" + innerHeight + " × " + devicePixelRatio'), '| версія', await g.ev('pisExe.v'));
      say('Меню, відеокарта:', await g.ev(text('#gpuHint')));
      await g.ev(`[...document.querySelectorAll('#capRow button')].pop().click()`);
      if (dlss) {
        await g.ev(pick('#dlssRow', 'Увімкнено'));
        await g.ev(pick('#fsrRow', 'Якість'));
        await g.ev(SHUT);
        await sleep(8000);
        await g.ev(GFX);
        say('Меню, DLSS:', await g.ev(text('#dlssHint')));
        say('Стан модуля:', await g.ev(DLSS));
        await g.ev(`document.querySelector('#dlssHint').scrollIntoView({ block: 'center' })`);
      }
      await g.shot(dlss ? 'menu-dlss' : 'menu');
      const tag = dlss ? 'dlss' : 'plain';
      for (const rays of [false, true]) {
        const r = rays ? '-rays' : '';
        if (!dlss) await measure(g, `${tag}${r}-full`, { fsr: 'Вимкнено', rays });
        await measure(g, `${tag}${r}-quality`, { fsr: 'Якість', rays });
        await measure(g, `${tag}${r}-speed`, { fsr: 'Швидкість', rays });
      }
      // Рух: тут видно сліди за предметами й тремтіння.
      const key = (type, code) => `dispatchEvent(new KeyboardEvent('${type}', { code: '${code}', key: '${code.at(-1).toLowerCase()}', bubbles: true }))`;
      await g.ev(key('keydown', 'KeyA'));
      await sleep(700);
      await g.shot(tag + '-moving');
      await g.ev(key('keyup', 'KeyA'));
      say('Помилки в грі:', await g.ev('ERR'));
    } catch (e) {
      say('ЗБІЙ:', e.message);
    }
    await g.close();
  }
}

await main().catch((e) => say('ЗБІЙ:', e.message));
const logs = path.join(data, 'dlss');
if (fs.existsSync(logs)) fs.cpSync(logs, path.join(out, 'dlss-logs'), { recursive: true });
fs.writeFileSync(path.join(out, 'result.txt'), note.join('\n') + '\n');
// Тимчасова тека створена вище саме для цього тесту.
try {
  fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
} catch (e) {
  console.warn('Не вдалося прибрати', data);
}
console.log('\nРезультати:', out);
process.exit(0);
