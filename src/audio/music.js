// Фонова музика зі свого набору гравця: день, ніч, місія, меню. Без набору мовчить.
import { SET } from '../core/settings.js';
import { mission } from '../missions/missions.js';
import { sun } from '../render/renderer.js';
import { musicOut } from './audio.js';

const tracks = new Map(); // назва → { el, g, url, v }
let night = false,
  trial = null, // мелодія, яку слухають у меню, і доки
  until = 0,
  now = null;

export const musicVol = () => (Number.isFinite(SET.mus) ? Math.max(0, Math.min(1, SET.mus / 100)) : 0.4);
export const musicState = () => ({ now, tracks: [...tracks].map(([k, t]) => [k, !t.el.paused, +t.v.toFixed(2), +t.el.currentTime.toFixed(1)]) });

export function setTracks(list) {
  const keep = new Map([...list].reverse());
  for (const [name, t] of tracks) {
    if (keep.get(name) === t.blob) continue; // та сама мелодія грає далі
    tracks.delete(name);
    t.el.pause();
    t.g.disconnect();
    t.el.removeAttribute('src');
    URL.revokeObjectURL(t.url);
  }
  for (const [name, blob] of list) {
    if (tracks.has(name)) continue;
    const el = new Audio(),
      url = URL.createObjectURL(blob);
    el.loop = true;
    el.preload = 'metadata';
    el.src = url;
    tracks.set(name, { el, url, blob, g: musicOut(el), v: 0 });
  }
}

const first = (...names) => names.find((n) => tracks.has(n)) || null;

// Прослухати мелодію 12 секунд.
export function playTrack(name) {
  if (!tracks.has(name)) return false;
  trial = name;
  until = performance.now() + 12000;
  tracks.get(name).el.currentTime = 0;
  return true;
}

function wanted() {
  if (!musicVol() || document.hidden) return null;
  if (performance.now() < until && tracks.has(trial)) return trial;
  // Два пороги, щоб у сутінках музика не стрибала туди-сюди.
  night = sun.intensity < (night ? 0.7 : 0.45);
  if (mission) return first('music-mission', 'music-day', 'music-night');
  if (document.querySelector('#menuSheet.on') && tracks.has('music-menu')) return 'music-menu';
  return night ? first('music-night', 'music-day') : first('music-day', 'music-night');
}

// Плавно переходить між мелодіями; кожна продовжується з місця, де стихла.
export function musicTick(dt) {
  if (!tracks.size) return void (now = null);
  now = wanted();
  for (const [name, t] of tracks) {
    const goal = name === now ? musicVol() : 0;
    if (goal && t.el.paused) t.el.play().catch(() => {});
    t.v += Math.max(-dt * 0.6, Math.min(dt * 0.4, goal - t.v));
    t.g.gain.value = t.v;
    if (!goal && t.v <= 0.001 && !t.el.paused) t.el.pause();
  }
}

// Вкладку згорнули: кадрів немає, тож спиняємо тут.
export function musicSleep() {
  if (document.hidden) for (const t of tracks.values()) t.el.pause();
}
