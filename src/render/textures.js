// Процедурні текстури, намальовані на canvas.
import * as THREE from 'three';
import { applyPhotos } from './photos.js';
import { ANI } from './renderer.js';

function cnv(w, h, draw, lin) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (!lin) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = ANI;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function noise(g, w, h, n, a, dark) {
  const c = dark ? '0,0,0' : '255,255,255';
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${c},${Math.random() * a})`;
    const s = 1 + Math.random() * 2;
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

function blots(g, w, h, n, rgb, a, rmax) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w,
      y = Math.random() * h,
      r = 4 + Math.random() * rmax,
      gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${rgb},${a})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}

function grain(g, x, y, w, h, base) {
  g.fillStyle = base;
  g.fillRect(x, y, w, h);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  for (let i = 0; i < h / 2.2; i++) {
    g.strokeStyle = `rgba(70,35,10,${0.06 + Math.random() * 0.16})`;
    g.lineWidth = 0.6 + Math.random() * 1.4;
    g.beginPath();
    const yy = y + Math.random() * h,
      ph = Math.random() * 6;
    g.moveTo(x, yy);
    for (let xx = x; xx <= x + w + 8; xx += 8) g.lineTo(xx, yy + Math.sin(xx * 0.04 + ph) * 1.6);
    g.stroke();
  }
  if (Math.random() < 0.6) {
    const kx = x + Math.random() * w,
      ky = y + h / 2;
    g.strokeStyle = 'rgba(70,35,10,.35)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(kx, ky, 6, Math.min(4, h / 3), 0, 0, 7);
    g.stroke();
  }
  g.restore();
}

export const TX = {};

// Вітраж: кольорові скельця у свинцевій сітці з квіткою посередині.
TX.vitrage = cnv(320, 256, (g, w, h) => {
  const C = ['#e8402f', '#f6b52c', '#2fae5b', '#2f6fe0', '#8d49d8', '#f07a24', '#46b8d8', '#f4e3a8'],
    cell = (pts, c) => {
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
      g.closePath();
      g.fillStyle = C[c % C.length];
      g.fill();
      g.stroke();
    };
  g.strokeStyle = '#1d1f24';
  g.lineWidth = 5;
  g.lineJoin = 'round';
  const P = [];
  for (let j = 0; j <= 4; j++)
    for (let i = 0; i <= 5; i++) {
      const edge = (v, n) => v === 0 || v === n;
      P.push([(i / 5) * w + (edge(i, 5) ? 0 : Math.sin(i * 7 + j * 3) * 14), (j / 4) * h + (edge(j, 4) ? 0 : Math.cos(i * 5 + j * 11) * 14)]);
    }
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 5; i++) {
      const a = j * 6 + i;
      cell([P[a], P[a + 1], P[a + 7]], i * 3 + j * 5);
      cell([P[a], P[a + 7], P[a + 6]], i * 5 + j * 3 + 2);
    }
  const x = w / 2,
    y = h / 2;
  for (let i = 0; i < 8; i++) {
    const t = (i / 8) * Math.PI * 2,
      at = (r, d) => [x + Math.cos(t + d) * r, y + Math.sin(t + d) * r];
    cell([[x, y], at(52, -0.36), at(84, 0), at(52, 0.36)], i % 2 ? 0 : 7);
  }
  g.beginPath();
  g.arc(x, y, 22, 0, 7);
  g.fillStyle = C[1];
  g.fill();
  g.stroke();
});

TX.crate = cnv(256, 256, (g, w, h) => {
  for (let i = 0; i < 4; i++) grain(g, 0, i * 64, w, 64, ['#bf8f57', '#b4844c', '#c59a62', '#ad7d46'][i]);
  g.strokeStyle = 'rgba(45,22,6,.6)';
  g.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.moveTo(0, i * 64);
    g.lineTo(w, i * 64);
    g.stroke();
  }
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate(-Math.PI / 4);
  grain(g, -190, -16, 380, 32, '#9c6c3a');
  g.strokeStyle = 'rgba(45,22,6,.5)';
  g.strokeRect(-190, -16, 380, 32);
  g.restore();
  const f = 30;
  grain(g, 0, 0, w, f, '#8e6234');
  grain(g, 0, h - f, w, f, '#8e6234');
  grain(g, 0, 0, f, h, '#946638');
  grain(g, w - f, 0, f, h, '#946638');
  g.strokeStyle = 'rgba(40,20,5,.75)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, w - 2, h - 2);
  g.strokeRect(f, f, w - 2 * f, h - 2 * f);
  for (const [x, y] of [
    [15, 15],
    [w - 15, 15],
    [15, h - 15],
    [w - 15, h - 15],
    [w / 2, 15],
    [w / 2, h - 15],
    [15, h / 2],
    [w - 15, h / 2],
  ]) {
    g.fillStyle = '#2e2e30';
    g.beginPath();
    g.arc(x, y, 3.2, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.beginPath();
    g.arc(x - 1, y - 1, 1.2, 0, 7);
    g.fill();
  }
  noise(g, w, h, 1800, 0.08, true);
  blots(g, w, h, 6, '60,35,15', 0.18, 26);
});

TX.plank = cnv(256, 64, (g, w, h) => {
  grain(g, 0, 0, w, h, '#cfa56c');
  g.strokeStyle = 'rgba(60,30,10,.55)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, w - 2, h - 2);
  g.fillStyle = '#333';
  for (const x of [10, w - 10]) {
    g.beginPath();
    g.arc(x, h / 2, 2.5, 0, 7);
    g.fill();
  }
  noise(g, w, h, 600, 0.08, true);
});

TX.concrete = cnv(512, 512, (g, w, h) => {
  g.fillStyle = '#8c8f92';
  g.fillRect(0, 0, w, h);
  blots(g, w, h, 30, '60,62,65', 0.12, 90);
  blots(g, w, h, 20, '210,210,205', 0.1, 80);
  noise(g, w, h, 12000, 0.2, true);
  noise(g, w, h, 8000, 0.16, false);
  g.strokeStyle = 'rgba(30,30,30,.5)';
  g.lineWidth = 3;
  g.strokeRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.14)';
  g.lineWidth = 1;
  g.strokeRect(3, 3, w - 6, h - 6);
  g.strokeStyle = 'rgba(30,30,30,.25)';
  g.lineWidth = 1;
  g.beginPath();
  let x = Math.random() * w,
    y = Math.random() * h;
  g.moveTo(x, y);
  for (let i = 0; i < 10; i++) {
    x += (Math.random() - 0.5) * 60;
    y += Math.random() * 30;
    g.lineTo(x, y);
  }
  g.stroke();
});

TX.brick = cnv(256, 256, (g, w, h) => {
  g.fillStyle = '#b5a796';
  g.fillRect(0, 0, w, h);
  noise(g, w, h, 3000, 0.2, true);
  const bh = 32,
    bw = 64;
  for (let r = 0; r < h / bh; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let c = -1; c <= w / bw; c++) {
      const x = c * bw + off + 2,
        y = r * bh + 2,
        k = Math.random() * 34;
      g.fillStyle = `rgb(${(150 + k) | 0},${(62 + k * 0.6) | 0},${(40 + k * 0.4) | 0})`;
      g.fillRect(x, y, bw - 4, bh - 4);
      g.fillStyle = 'rgba(255,255,255,.08)';
      g.fillRect(x, y, bw - 4, 3);
      g.fillStyle = 'rgba(0,0,0,.15)';
      g.fillRect(x, y + bh - 7, bw - 4, 3);
    }
  }
  noise(g, w, h, 6000, 0.18, true);
  noise(g, w, h, 2500, 0.1, false);
  blots(g, w, h, 8, '40,30,25', 0.18, 40);
});

TX.metal = cnv(256, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, '#a5acb3');
  gr.addColorStop(1, '#7f878f');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  for (let y = 8; y < h; y += 16)
    for (let x = ((y / 16) | 0) % 2 ? 8 : 0; x < w; x += 16) {
      g.save();
      g.translate(x, y);
      g.rotate(Math.PI / 4);
      g.fillStyle = 'rgba(255,255,255,.28)';
      g.fillRect(-5, -1.5, 10, 3);
      g.fillStyle = 'rgba(0,0,0,.25)';
      g.fillRect(-5, 1.5, 10, 1.5);
      g.restore();
    }
  noise(g, w, h, 3000, 0.15, true);
  blots(g, w, h, 6, '120,70,30', 0.25, 20);
  g.strokeStyle = 'rgba(0,0,0,.4)';
  g.lineWidth = 3;
  g.strokeRect(1, 1, w - 2, h - 2);
});

function barrelTex(col, haz) {
  return cnv(512, 256, (g, W, H) => {
    g.scale(2, 2);
    const w = W / 2,
      h = H / 2;
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 8; i++) gr.addColorStop(i / 8, i % 2 ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.2)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    if (haz) {
      g.save();
      g.beginPath();
      g.rect(0, h * 0.4, w, h * 0.22);
      g.clip();
      g.fillStyle = '#f2c200';
      g.fillRect(0, h * 0.4, w, h * 0.22);
      g.fillStyle = '#151515';
      const bh = h * 0.22;
      for (let x = -bh; x < w + bh; x += 26) {
        g.beginPath();
        g.moveTo(x, h * 0.62);
        g.lineTo(x + 13, h * 0.62);
        g.lineTo(x + 13 + bh, h * 0.4);
        g.lineTo(x + bh, h * 0.4);
        g.fill();
      }
      g.restore();
      g.fillStyle = '#fff';
      g.font = 'bold 12px Rubik,sans-serif';
      g.textAlign = 'center';
      for (const x of [w * 0.25, w * 0.75]) g.fillText('ВИБУХОНЕБЕЗПЕЧНО', x, h * 0.3);
      for (const x of [w * 0.25, w * 0.75]) {
        g.fillStyle = '#fff';
        g.beginPath();
        g.moveTo(x, h * 0.68);
        g.lineTo(x + 10, h * 0.88);
        g.lineTo(x - 10, h * 0.88);
        g.fill();
        g.fillStyle = '#c8322b';
        g.fillRect(x - 1.5, h * 0.73, 3, 8);
        g.fillRect(x - 1.5, h * 0.84, 3, 2.5);
      }
    }
    for (const y of [h * 0.17, h * 0.83]) {
      g.fillStyle = 'rgba(0,0,0,.4)';
      g.fillRect(0, y - 4, w, 8);
      g.fillStyle = 'rgba(255,255,255,.25)';
      g.fillRect(0, y - 4, w, 2);
    }
    blots(g, w, h, 16, '110,55,20', 0.55, 10);
    noise(g, w, h, 2500, 0.15, true);
    noise(g, w, h, 600, 0.12, false);
  });
}

TX.barrel = barrelTex('#2f5f9e');

TX.xbarrel = barrelTex('#b62c25', true);

TX.cap = cnv(128, 128, (g, w, h) => {
  g.fillStyle = '#7d8389';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,0,0,.45)';
  g.lineWidth = 5;
  for (const r of [58, 44]) {
    g.beginPath();
    g.arc(64, 64, r, 0, 7);
    g.stroke();
  }
  g.fillStyle = '#55595e';
  g.beginPath();
  g.arc(88, 46, 9, 0, 7);
  g.fill();
  noise(g, w, h, 1500, 0.2, true);
});

TX.rocket = cnv(128, 256, (g, w, h) => {
  g.fillStyle = '#eceeef';
  g.fillRect(0, 0, w, h);
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, 'rgba(0,0,0,.18)');
  gr.addColorStop(0.35, 'rgba(255,255,255,.2)');
  gr.addColorStop(1, 'rgba(0,0,0,.18)');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#c8322b';
  g.fillRect(0, h - 40, w, 40);
  g.fillStyle = '#222';
  g.fillRect(0, h - 48, w, 6);
  g.fillRect(0, 22, w, 4);
  for (let x = 0; x < w; x += 32) g.fillRect(x, h - 40, 16, 8);
  g.save();
  g.translate(w * 0.5, h * 0.48);
  g.rotate(-Math.PI / 2);
  g.fillStyle = '#1d2a44';
  g.font = 'bold 28px Rubik,sans-serif';
  g.textAlign = 'center';
  g.fillText('ДС-1', 0, 10);
  g.restore();
  noise(g, w, h, 800, 0.06, true);
});

TX.carbon = cnv(64, 64, (g, w, h) => {
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const a = (x + y) % 2;
      const gr = g.createLinearGradient(x * 8, y * 8, a ? x * 8 + 8 : x * 8, a ? y * 8 : y * 8 + 8);
      gr.addColorStop(0, '#1b1d21');
      gr.addColorStop(0.5, '#3b3f46');
      gr.addColorStop(1, '#1b1d21');
      g.fillStyle = gr;
      g.fillRect(x * 8, y * 8, 8, 8);
    }
});

TX.carbon.repeat.set(2, 2);

TX.iron = cnv(128, 64, (g, w, h) => {
  g.fillStyle = '#2a2d31';
  g.fillRect(0, 0, w, h);
  noise(g, w, h, 2000, 0.25, false);
  g.fillStyle = '#45494f';
  g.fillRect(0, h / 2 - 4, w, 8);
  g.fillStyle = '#777';
  for (let x = 4; x < w; x += 16) {
    g.beginPath();
    g.arc(x, h / 2, 1.6, 0, 7);
    g.fill();
  }
  blots(g, w, h, 6, '110,60,25', 0.4, 8);
});

TX.ball = cnv(256, 128, (g, w, h) => {
  const cs = ['#e8483b', '#ffffff', '#2f7fd8', '#ffffff', '#f4c430', '#ffffff'];
  cs.forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect((i * w) / 6, 0, w / 6 + 1, h);
  });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, 10);
  g.fillRect(0, h - 10, w, 10);
  noise(g, w, h, 600, 0.06, true);
});

TX.shirt = cnv(64, 64, (g, w, h) => {
  g.fillStyle = '#3466a8';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.07)';
  for (let i = 0; i < w; i += 3) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, h);
    g.stroke();
  }
  noise(g, w, h, 500, 0.15, true);
});

TX.jeans = cnv(64, 64, (g, w, h) => {
  g.fillStyle = '#2b4468';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.1)';
  for (let i = -h; i < w; i += 3) {
    g.beginPath();
    g.moveTo(i, h);
    g.lineTo(i + h, 0);
    g.stroke();
  }
  noise(g, w, h, 500, 0.15, true);
});

TX.skin = cnv(64, 64, (g, w, h) => {
  g.fillStyle = '#dcae84';
  g.fillRect(0, 0, w, h);
  noise(g, w, h, 400, 0.06, true);
});

TX.face = cnv(64, 64, (g, w, h) => {
  g.fillStyle = '#dcae84';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#4a2c1a';
  g.fillRect(0, 0, w, 12);
  g.fillStyle = '#fff';
  g.fillRect(14, 24, 12, 9);
  g.fillRect(38, 24, 12, 9);
  g.fillStyle = '#1d2433';
  g.fillRect(19, 26, 6, 6);
  g.fillRect(43, 26, 6, 6);
  g.fillStyle = '#9c4a3a';
  g.fillRect(22, 46, 20, 4);
});

TX.hair = cnv(64, 64, (g, w, h) => {
  g.fillStyle = '#4a2c1a';
  g.fillRect(0, 0, w, h);
  noise(g, w, h, 600, 0.2, true);
});

TX.tire = cnv(128, 32, (g, w, h) => {
  g.fillStyle = '#1c1d1f';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#303236';
  for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 4, h);
  noise(g, w, h, 400, 0.2, false);
});

TX.paint = cnv(128, 128, (g, w, h) => {
  g.fillStyle = '#c93a24';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#f4f4f2';
  g.fillRect(0, h * 0.44, w, h * 0.12);
  g.fillStyle = 'rgba(0,0,0,.25)';
  g.fillRect(0, h * 0.42, w, 2);
  g.fillRect(0, h * 0.56, w, 2);
  noise(g, w, h, 500, 0.05, true);
});

TX.skyS = cnv(4, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#2b3a6b');
  gr.addColorStop(0.5, '#c9708a');
  gr.addColorStop(0.8, '#f29a52');
  gr.addColorStop(1, '#ffd29a');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
});

TX.skyN = cnv(4, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#02040b');
  gr.addColorStop(0.6, '#0b1430');
  gr.addColorStop(1, '#1c2a44');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
});

TX.brick1 = cnv(128, 64, (g, w, h) => {
  g.fillStyle = '#b5a796';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#a3492e';
  g.fillRect(4, 4, w - 8, h - 8);
  g.fillStyle = 'rgba(255,255,255,.1)';
  g.fillRect(4, 4, w - 8, 5);
  noise(g, w, h, 1500, 0.2, true);
  blots(g, w, h, 4, '60,30,20', 0.25, 16);
});

TX.net = cnv(128, 128, (g, w, h) => {
  g.fillStyle = '#1f8a4c';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.25)';
  g.lineWidth = 1;
  for (let i = 0; i < w; i += 8) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, h);
    g.moveTo(0, i);
    g.lineTo(w, i);
    g.stroke();
  }
  g.strokeStyle = '#f4c430';
  g.lineWidth = 8;
  g.strokeRect(4, 4, w - 8, h - 8);
});

TX.pin = cnv(64, 128, (g, w, h) => {
  g.fillStyle = '#f6f4ee';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#d1342a';
  g.fillRect(0, h * 0.14, w, 6);
  g.fillRect(0, h * 0.22, w, 6);
  noise(g, w, h, 300, 0.05, true);
});

TX.dyn = cnv(64, 128, (g, w, h) => {
  g.fillStyle = '#c22a20';
  g.fillRect(0, 0, w, h);
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, 'rgba(0,0,0,.25)');
  gr.addColorStop(0.4, 'rgba(255,255,255,.18)');
  gr.addColorStop(1, 'rgba(0,0,0,.25)');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  g.font = 'bold 15px Rubik,sans-serif';
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate(-Math.PI / 2);
  g.textAlign = 'center';
  g.fillText('ТНТ', 0, 6);
  g.restore();
});

TX.nuke = cnv(128, 128, (g, w, h) => {
  g.fillStyle = '#55633a';
  g.fillRect(0, 0, w, h);
  noise(g, w, h, 1500, 0.2, true);
  g.fillStyle = '#f4c430';
  g.beginPath();
  g.arc(64, 64, 30, 0, 7);
  g.fill();
  g.fillStyle = '#151515';
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
    g.beginPath();
    g.moveTo(64, 64);
    g.arc(64, 64, 26, a - 0.5, a + 0.5);
    g.fill();
  }
  g.fillStyle = '#f4c430';
  g.beginPath();
  g.arc(64, 64, 6, 0, 7);
  g.fill();
  g.fillStyle = '#151515';
  g.beginPath();
  g.arc(64, 64, 4, 0, 7);
  g.fill();
});

TX.lava = cnv(128, 128, (g, w, h) => {
  g.fillStyle = '#7a1405';
  g.fillRect(0, 0, w, h);
  blots(g, w, h, 40, '255,140,20', 0.7, 22);
  blots(g, w, h, 25, '255,220,80', 0.6, 10);
  blots(g, w, h, 15, '40,5,0', 0.6, 14);
});

TX.target = cnv(128, 128, (g, w, h) => {
  const r = [
    [62, '#f4f4f2'],
    [50, '#d1342a'],
    [38, '#f4f4f2'],
    [26, '#d1342a'],
    [13, '#f4c430'],
  ];
  for (const [rr, c] of r) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(64, 64, rr, 0, 7);
    g.fill();
  }
});

TX.camo = cnv(128, 128, (g, w, h) => {
  g.fillStyle = '#55633a';
  g.fillRect(0, 0, w, h);
  blots(g, w, h, 14, '40,48,28', 0.9, 26);
  blots(g, w, h, 10, '110,100,60', 0.8, 20);
  noise(g, w, h, 1500, 0.15, true);
});

TX.woodb = cnv(128, 128, (g, w, h) => {
  for (let i = 0; i < 4; i++) grain(g, 0, i * 32, w, 32, ['#b98a52', '#a97c48', '#c39560', '#b0824c'][i]);
  g.strokeStyle = 'rgba(45,22,6,.6)';
  g.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.moveTo(0, i * 32);
    g.lineTo(w, i * 32);
    g.stroke();
  }
  g.strokeRect(1, 1, w - 2, h - 2);
  noise(g, w, h, 800, 0.08, true);
});

TX.basalt = cnv(128, 128, (g, w, h) => {
  g.fillStyle = '#2b2826';
  g.fillRect(0, 0, w, h);
  blots(g, w, h, 20, '70,60,55', 0.5, 16);
  noise(g, w, h, 2500, 0.25, false);
  noise(g, w, h, 2500, 0.3, true);
});

TX.belt = cnv(64, 128, (g, w, h) => {
  g.fillStyle = '#26282c';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#f4c430';
  g.lineWidth = 5;
  for (let y = 8; y < h; y += 32) {
    g.beginPath();
    g.moveTo(12, y + 14);
    g.lineTo(32, y);
    g.lineTo(52, y + 14);
    g.stroke();
  }
  noise(g, w, h, 500, 0.15, false);
});

TX.belt.repeat.set(1, 3);

TX.goalnet = cnv(64, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.9)';
  g.lineWidth = 2;
  for (let i = 0; i <= w; i += 8) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, h);
    g.moveTo(0, i);
    g.lineTo(w, i);
    g.stroke();
  }
});

TX.goalnet.repeat.set(5, 2);

TX.sky = cnv(4, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#3f7fc4');
  gr.addColorStop(0.55, '#8fbbe0');
  gr.addColorStop(1, '#d9ebf7');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
});

// Земля під травою: ґрунт і дрібні стебла, без швів по краях.
TX.ground = cnv(1024, 1024, (g, w, h) => {
  g.fillStyle = '#455626';
  g.fillRect(0, 0, w, h);
  const wrap = (x, y, r, f) => {
    for (const dx of [0, x < r ? w : x > w - r ? -w : 0])
      for (const dy of [0, y < r ? h : y > h - r ? -h : 0]) f(x + dx, y + dy);
  };
  for (let i = 0; i < 160; i++) {
    const r = 30 + Math.random() * 70,
      c = ['70,58,34', '58,82,32', '96,108,48', '44,58,24'][i % 4];
    wrap(Math.random() * w, Math.random() * h, r, (x, y) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${c},.3)`);
      gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    });
  }
  for (let i = 0; i < 26000; i++) {
    const a = Math.random() * 6.28,
      l = 4 + Math.random() * 11,
      k = i / 26000;
    g.strokeStyle = `hsla(${72 + Math.random() * 28},${32 + Math.random() * 18}%,${15 + k * 9 + Math.random() * 7}%,.7)`;
    g.lineWidth = 0.8 + Math.random() * 1.2;
    wrap(Math.random() * w, Math.random() * h, l, (x, y) => {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    });
  }
});

// Карти рельєфу й шорсткості (порожні, якщо фото не завантажились).
export const NM = {};

export const RM = {};

applyPhotos(TX, NM, RM, (im) => {
  const t = new THREE.Texture(im);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ANI;
  t.needsUpdate = true;
  return t;
});
