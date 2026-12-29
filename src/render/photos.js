// Фототекстури Poly Haven (CC0). Якщо вони не завантажились, гра лишається з намальованими.
import { pc } from '../core/device.js';

// Файл і потрібні карти: c — колір, n — рельєф, r — шорсткість.
const FILES = {
  worn: ['concrete_floor_worn_001', 'cn'],
  concrete: ['concrete_floor_02', 'cnr'],
  brick: ['red_brick', 'cnr'],
  wood: ['wood_planks', 'c'],
  metal: ['metal_plate', 'cn'],
  rust: ['rusty_metal_02', 'c'],
};

const one = (file) =>
  new Promise((ok, no) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = no;
    im.src = import.meta.env.BASE_URL + 'textures/' + file + '.jpg';
  });

async function load() {
  const out = {};
  await Promise.all(
    Object.entries(FILES).flatMap(([k, [name, maps]]) =>
      [...maps].map(async (m) => {
        out[k + '_' + m] = await one(name + '_' + m);
      }),
    ),
  );
  return out;
}

const PH = await Promise.race([load(), new Promise((ok) => setTimeout(ok, 15000, null))]).catch(() => null);

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

// Перефарбовує фото під потрібний середній колір, зберігаючи деталі.
function tone(im, size, hex, contrast, sat) {
  const c = canvas(size, size),
    g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, size, size);
  const d = g.getImageData(0, 0, size, size),
    a = d.data,
    m = [0, 0, 0],
    t = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) m[k] += a[i + k];
  for (let k = 0; k < 3; k++) m[k] = m[k] / (a.length / 4) || 1;
  const ml = (m[0] + m[1] + m[2]) / 3;
  for (let i = 0; i < a.length; i += 4) {
    const l = (a[i] + a[i + 1] + a[i + 2]) / 3 / ml;
    for (let k = 0; k < 3; k++) {
      const r = l + (a[i + k] / m[k] - l) * sat;
      a[i + k] = t[k] * (1 + (r - 1) * contrast);
    }
  }
  g.putImageData(d, 0, 0);
  return c;
}

// Карта рельєфу з яскравості малюнка: темні щілини стають заглибленнями.
function relief(src, k) {
  const w = src.width,
    h = src.height,
    s = src.getContext('2d').getImageData(0, 0, w, h).data,
    c = canvas(w, h),
    g = c.getContext('2d'),
    o = g.createImageData(w, h),
    H = new Float32Array(w * h);
  for (let i = 0; i < H.length; i++) H[i] = (s[i * 4] + s[i * 4 + 1] + s[i * 4 + 2]) / 765;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (H[y * w + ((x + w - 1) % w)] - H[y * w + ((x + 1) % w)]) * k,
        dy = (H[((y + 1) % h) * w + x] - H[((y + h - 1) % h) * w + x]) * k,
        l = Math.hypot(dx, dy, 1),
        i = (y * w + x) * 4;
      o.data[i] = (dx / l) * 127 + 128;
      o.data[i + 1] = (dy / l) * 127 + 128;
      o.data[i + 2] = (1 / l) * 127 + 128;
      o.data[i + 3] = 255;
    }
  g.putImageData(o, 0, 0);
  return c;
}

// Лише плями іржі на прозорому тлі.
function rustLayer(im) {
  const c = canvas(512, 512),
    g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, 512, 512);
  const d = g.getImageData(0, 0, 512, 512),
    a = d.data;
  for (let i = 0; i < a.length; i += 4) {
    const s = (a[i] - a[i + 2]) / 255;
    a[i + 3] = Math.max(0, Math.min(1, (s - 0.35) * 2.4)) * 235;
    a[i] *= 0.62;
    a[i + 1] *= 0.5;
    a[i + 2] *= 0.6;
  }
  g.putImageData(d, 0, 0);
  return c;
}

// Межі дощок на фото wood_planks (частки висоти).
const BOARD = [0, 0.135, 0.248, 0.368, 0.468, 0.571, 0.693, 0.794, 0.895, 1];

function board(g, src, n, x, y, w, h) {
  const S = src.width,
    i = n % 9,
    y0 = (BOARD[i] + 0.012) * S,
    y1 = (BOARD[i + 1] - 0.012) * S,
    sw = Math.min(S * 0.9, ((y1 - y0) * w) / h),
    sx = ((n * 0.37) % 1) * (S * 0.95 - sw) + S * 0.025;
  g.drawImage(src, sx, y0, sw, y1 - y0, x, y, w, h);
  g.fillStyle = 'rgba(255,235,200,.16)';
  g.fillRect(x, y, w, 2);
  g.fillStyle = 'rgba(30,14,4,.5)';
  g.fillRect(x, y + h - 3, w, 3);
}

function upright(g, src, n, x, y, w, h) {
  g.save();
  g.translate(x + w, y);
  g.rotate(Math.PI / 2);
  board(g, src, n, 0, 0, h, w);
  g.restore();
}

function dot(g, x, y, r, c) {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}

function bolt(g, x, y, r) {
  dot(g, x + 1, y + 1.5, r + 1.5, 'rgba(0,0,0,.45)');
  dot(g, x, y, r, '#6d6f72');
  dot(g, x - r * 0.3, y - r * 0.3, r * 0.35, 'rgba(255,255,255,.5)');
}

function redraw(tex, w, h, draw) {
  const c = tex.image;
  c.width = w;
  c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  tex.needsUpdate = true;
}

// Замінює намальовані текстури фотографічними. mk створює текстуру з полотна чи фото.
export function applyPhotos(TX, NM, RM, mk) {
  if (!PH) return;
  const wood = tone(PH.wood_c, 1024, 0xa67a4a, 1.25, 0.6),
    dark = tone(PH.wood_c, 1024, 0x7c5732, 1.25, 0.6),
    rust = rustLayer(PH.rust_c);

  redraw(TX.crate, 512, 512, (g, w, h) => {
    const f = 60;
    for (let i = 0; i < 4; i++) board(g, wood, i * 2 + 1, 0, i * 128, w, 128);
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(-Math.PI / 4);
    g.fillStyle = 'rgba(20,9,2,.45)';
    g.fillRect(-380, -36, 760, 80);
    board(g, dark, 4, -380, -34, 760, 68);
    g.restore();
    g.fillStyle = 'rgba(20,9,2,.4)';
    g.fillRect(f, f, w - 2 * f, 7);
    g.fillRect(f, f, 7, h - 2 * f);
    board(g, dark, 2, 0, 0, w, f);
    board(g, dark, 7, 0, h - f, w, f);
    upright(g, dark, 5, 0, f, f, h - 2 * f);
    upright(g, dark, 8, w - f, f, f, h - 2 * f);
    for (const x of [30, w / 2, w - 30])
      for (const y of [30, h / 2, h - 30]) if (x !== w / 2 || y !== h / 2) bolt(g, x, y, 6);
    g.strokeStyle = 'rgba(25,12,3,.7)';
    g.lineWidth = 4;
    g.strokeRect(1, 1, w - 2, h - 2);
  });
  redraw(TX.plank, 512, 128, (g, w, h) => {
    board(g, wood, 3, 0, 0, w, h);
    for (const x of [20, w - 20]) for (const y of [32, h - 32]) bolt(g, x, y, 4);
    g.strokeStyle = 'rgba(40,20,5,.55)';
    g.lineWidth = 4;
    g.strokeRect(1, 1, w - 2, h - 2);
  });
  redraw(TX.woodb, 512, 512, (g, w, h) => {
    for (let i = 0; i < 4; i++) board(g, wood, i + 4, 0, i * 128, w, 128);
    g.strokeStyle = 'rgba(40,20,5,.6)';
    g.lineWidth = 6;
    g.strokeRect(1, 1, w - 2, h - 2);
  });
  for (const k of ['crate', 'plank', 'woodb']) NM[k] = mk(relief(TX[k].image, 2.2));

  redraw(TX.concrete, 1024, 1024, (g, w, h) => {
    g.drawImage(tone(PH.concrete_c, 1024, 0x8d9093, 0.55, 0.4), 0, 0);
    g.strokeStyle = 'rgba(25,26,28,.5)';
    g.lineWidth = 6;
    g.strokeRect(0, 0, w, h);
  });
  NM.concrete = mk(PH.concrete_n);
  RM.concrete = mk(PH.concrete_r);

  // Чотири плити, кожна повернута по-своєму, щоб візерунок землі не повторювався помітно.
  const G = pc() ? 2048 : 1024,
    s = G / 2,
    worn = tone(PH.worn_c, s, 0x85888a, 1.1, 0.35);
  redraw(TX.ground, G, G, (g) => {
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * s,
        y = (i >> 1) * s;
      g.save();
      g.translate(x + s / 2, y + s / 2);
      g.rotate((i * Math.PI) / 2);
      g.drawImage(worn, -s / 2, -s / 2, s, s);
      g.restore();
      g.fillStyle = ['rgba(255,255,255,.015)', 'rgba(0,0,0,.02)', 'rgba(0,0,0,.01)', 'rgba(255,255,255,.01)'][i];
      g.fillRect(x, y, s, s);
    }
    const q = G / 512;
    g.fillStyle = 'rgba(28,29,31,.75)';
    for (const p of [0, s, G]) {
      g.fillRect(p - q, 0, q * 2, G);
      g.fillRect(0, p - q, G, q * 2);
    }
  });
  NM.ground = mk(PH.worn_n);

  redraw(TX.brick, 1024, 1024, (g, w, h) => g.drawImage(PH.brick_c, 0, 0, w, h));
  NM.brick = mk(PH.brick_n);
  RM.brick = mk(PH.brick_r);
  redraw(TX.brick1, 512, 256, (g, w, h) => {
    g.drawImage(tone(PH.worn_c, 512, 0xa8523a, 0.55, 0.2), 0, 0, 512, 256, 0, 0, w, h);
    g.strokeStyle = '#8f8a82';
    g.lineWidth = 16;
    g.strokeRect(0, 0, w, h);
  });
  NM.brick1 = mk(relief(TX.brick1.image, 2));

  redraw(TX.metal, 1024, 1024, (g, w, h) => {
    g.drawImage(tone(PH.metal_c, 1024, 0x949ba2, 0.95, 0.1), 0, 0);
    g.globalAlpha = 0.35;
    g.drawImage(rust, 0, 0, w, h);
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(0,0,0,.4)';
    g.lineWidth = 8;
    g.strokeRect(1, 1, w - 2, h - 2);
  });
  NM.metal = mk(PH.metal_n);

  for (const [k, alpha] of [
    ['barrel', 0.8],
    ['xbarrel', 0.6],
    ['cap', 0.7],
    ['iron', 0.6],
  ]) {
    const c = TX[k].image,
      g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = alpha;
    g.drawImage(rust, 0, 0, 512, (512 * c.height) / c.width, 0, 0, c.width, c.height);
    TX[k].needsUpdate = true;
  }
}
