// Звуки, згенеровані через Web Audio.
import { cam } from '../render/renderer.js';

export function beep1() {
  if (!AC) return;
  try {
    const o = AC.createOscillator(),
      g = AC.createGain();
    o.type = 'square';
    o.frequency.value = 880;
    g.gain.value = 0.05;
    o.connect(g);
    g.connect(AC.destination);
    o.start();
    o.stop(AC.currentTime + 0.07);
  } catch (e) {}
}

export function chirp() {
  if (!AC) return;
  try {
    const o = AC.createOscillator(),
      g = AC.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1100, AC.currentTime);
    o.frequency.exponentialRampToValueAtTime(650, AC.currentTime + 0.12);
    g.gain.value = 0.04;
    o.connect(g);
    g.connect(AC.destination);
    o.start();
    o.stop(AC.currentTime + 0.13);
  } catch (e) {}
}

export function bark() {
  if (!AC) return;
  try {
    const o = AC.createOscillator(),
      g = AC.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(320, AC.currentTime);
    o.frequency.exponentialRampToValueAtTime(180, AC.currentTime + 0.12);
    g.gain.value = 0.05;
    o.connect(g);
    g.connect(AC.destination);
    o.start();
    o.stop(AC.currentTime + 0.13);
  } catch (e) {}
}

export function beep() {
  audioInit();
  if (!AC) return;
  try {
    for (const [f, t0] of [
      [420, 0],
      [420, 0.22],
    ]) {
      const o = AC.createOscillator(),
        g = AC.createGain();
      o.type = 'square';
      o.frequency.value = f;
      g.gain.value = 0.07;
      o.connect(g);
      g.connect(AC.destination);
      o.start(AC.currentTime + t0);
      o.stop(AC.currentTime + t0 + 0.16);
    }
  } catch (e) {}
}

let AC = null;

let noiseBuf = null;

let hitBuf = null;

let lastHit = 0;

export function hitSnd(ev) {
  if (!AC || !hitBuf || !ev.contact) return;
  const v = Math.abs(ev.contact.getImpactVelocityAlongNormal());
  if (v < 3.5) return;
  const now = performance.now();
  if (now - lastHit < 45) return;
  lastHit = now;
  const p = ev.target.position,
    d = cam.position.distanceTo(p),
    vol = Math.min(0.5, v / 25) * Math.max(0, 1 - d / 50);
  if (vol < 0.02) return;
  try {
    const s = AC.createBufferSource();
    s.buffer = hitBuf;
    const f = AC.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 300 + Math.random() * 500;
    const g = AC.createGain();
    g.gain.value = vol;
    s.connect(f);
    f.connect(g);
    g.connect(AC.destination);
    s.start();
  } catch (e) {}
}

export function glassSnd(v) {
  if (!AC) return;
  try {
    const s = AC.createBufferSource();
    s.buffer = noiseBuf;
    const f = AC.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 3000;
    const g = AC.createGain();
    g.gain.value = v;
    s.connect(f);
    f.connect(g);
    g.connect(AC.destination);
    s.start();
    s.stop(AC.currentTime + 0.35);
  } catch (e) {}
}

export function audioInit() {
  if (AC) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const n = (AC.sampleRate * 0.9) | 0;
    noiseBuf = AC.createBuffer(1, n, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const n2 = (AC.sampleRate * 0.12) | 0;
    hitBuf = AC.createBuffer(1, n2, AC.sampleRate);
    const d2 = hitBuf.getChannelData(0);
    for (let i = 0; i < n2; i++) d2[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n2, 6);
  } catch (e) {
    AC = null;
  }
}

export function boomSnd(v) {
  if (!AC || v <= 0.02) return;
  try {
    const s = AC.createBufferSource();
    s.buffer = noiseBuf;
    const f = AC.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    const g = AC.createGain();
    g.gain.value = Math.min(1, v);
    s.connect(f);
    f.connect(g);
    g.connect(AC.destination);
    s.start();
  } catch (e) {}
}

// Портали: 0 і 1 — відкрився синій чи помаранчевий, 2 — не вийшло або закрився, 3 — хтось пройшов.
export function portalSnd(k) {
  if (!AC) return;
  try {
    const t = AC.currentTime,
      o = AC.createOscillator(),
      g = AC.createGain(),
      [a, b, len, vol] = [[300, 880, 0.28, 0.07], [240, 660, 0.3, 0.07], [260, 80, 0.25, 0.06], [520, 210, 0.35, 0.08]][k];
    o.type = k === 2 ? 'sawtooth' : 'sine';
    o.frequency.setValueAtTime(a, t);
    o.frequency.exponentialRampToValueAtTime(b, t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g);
    g.connect(AC.destination);
    o.start(t);
    o.stop(t + len);
  } catch (e) {}
}

let jet = null;

// Гул джетпака: v — сила тяги, 0 — тихо.
export function jetSnd(v) {
  if (!AC || (!jet && !v)) return;
  try {
    if (!jet) {
      const n = AC.sampleRate,
        buf = AC.createBuffer(1, n, n),
        d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const s = AC.createBufferSource(),
        f = AC.createBiquadFilter(),
        g = AC.createGain();
      s.buffer = buf;
      s.loop = true;
      f.type = 'lowpass';
      g.gain.value = 0;
      s.connect(f);
      f.connect(g);
      g.connect(AC.destination);
      s.start();
      jet = { f, g };
    }
    jet.g.gain.setTargetAtTime(v * 0.16, AC.currentTime, 0.05);
    if (v) jet.f.frequency.setTargetAtTime(350 + v * 900, AC.currentTime, 0.08);
  } catch (e) {}
}

let eng = null;

export function engStart() {
  if (!AC || eng) return;
  try {
    const o = AC.createOscillator(),
      f = AC.createBiquadFilter(),
      g = AC.createGain();
    o.type = 'sawtooth';
    o.frequency.value = 50;
    f.type = 'lowpass';
    f.frequency.value = 600;
    g.gain.value = 0;
    o.connect(f);
    f.connect(g);
    g.connect(AC.destination);
    o.start();
    eng = { o, g };
  } catch (e) {}
}

export function engStop() {
  if (!eng) return;
  const E = eng;
  eng = null;
  try {
    E.g.gain.setTargetAtTime(0, AC.currentTime, 0.05);
    setTimeout(() => {
      try {
        E.o.stop();
      } catch (e) {}
    }, 400);
  } catch (e) {}
}

export function engSet(fq, v) {
  if (!eng) return;
  try {
    eng.o.frequency.setTargetAtTime(fq, AC.currentTime, 0.06);
    eng.g.gain.setTargetAtTime(v, AC.currentTime, 0.06);
  } catch (e) {}
}
