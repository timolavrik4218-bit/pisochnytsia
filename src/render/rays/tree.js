// Дерево коробок: промінь перевіряє лише те, до чиєї коробки доторкнувся, а решту оминає.
// Вузли лежать підряд, тож відеокарті не потрібен стек: у кожному записано, куди йти, коли він не цікавий.

export const END = 1e7; // «далі нічого немає»

const BINS = 12,
  low = new Float64Array(BINS * 3),
  high = new Float64Array(BINS * 3),
  many = new Int32Array(BINS),
  cost = new Float64Array(BINS);

let box, out, order, leaf, next, base;

const area = (x, y, z) => x * y + y * z + z * x;

function split(lo, hi) {
  const me = next++;
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity,
    cx0 = Infinity,
    cy0 = Infinity,
    cz0 = Infinity,
    cx1 = -Infinity,
    cy1 = -Infinity,
    cz1 = -Infinity;
  for (let i = lo; i < hi; i++) {
    const k = order[i] * 6,
      a = box[k],
      b = box[k + 1],
      c = box[k + 2],
      d = box[k + 3],
      e = box[k + 4],
      f = box[k + 5],
      x = a + d,
      y = b + e,
      z = c + f;
    if (a < x0) x0 = a;
    if (b < y0) y0 = b;
    if (c < z0) z0 = c;
    if (d > x1) x1 = d;
    if (e > y1) y1 = e;
    if (f > z1) z1 = f;
    if (x < cx0) cx0 = x;
    if (y < cy0) cy0 = y;
    if (z < cz0) cz0 = z;
    if (x > cx1) cx1 = x;
    if (y > cy1) cy1 = y;
    if (z > cz1) cz1 = z;
  }
  const o = (base + me) * 8;
  out[o] = x0;
  out[o + 1] = y0;
  out[o + 2] = z0;
  out[o + 4] = x1;
  out[o + 5] = y1;
  out[o + 6] = z1;
  const n = hi - lo;
  if (n <= leaf) {
    out[o + 7] = lo * 8 + n;
    out[o + 3] = base + next;
    return;
  }
  out[o + 7] = -1;
  const ex = cx1 - cx0,
    ey = cy1 - cy0,
    ez = cz1 - cz0,
    axis = ex > ey ? (ex > ez ? 0 : 2) : ey > ez ? 1 : 2,
    from = axis === 0 ? cx0 : axis === 1 ? cy0 : cz0,
    size = axis === 0 ? ex : axis === 1 ? ey : ez;
  let mid = (lo + hi) >> 1;
  if (size > 1e-7) {
    // Ділимо там, де обидві половини виходять найтіснішими.
    const k = (BINS * 0.9999) / size;
    low.fill(Infinity);
    high.fill(-Infinity);
    many.fill(0);
    for (let i = lo; i < hi; i++) {
      const q = order[i] * 6,
        b = ((box[q + axis] + box[q + 3 + axis] - from) * k) | 0;
      many[b]++;
      for (let j = 0; j < 3; j++) {
        if (box[q + j] < low[b * 3 + j]) low[b * 3 + j] = box[q + j];
        if (box[q + 3 + j] > high[b * 3 + j]) high[b * 3 + j] = box[q + 3 + j];
      }
    }
    let a0 = Infinity, a1 = Infinity, a2 = Infinity, b0 = -Infinity, b1 = -Infinity, b2 = -Infinity, c = 0;
    for (let i = 0; i < BINS - 1; i++) {
      const q = i * 3;
      a0 = Math.min(a0, low[q]); a1 = Math.min(a1, low[q + 1]); a2 = Math.min(a2, low[q + 2]);
      b0 = Math.max(b0, high[q]); b1 = Math.max(b1, high[q + 1]); b2 = Math.max(b2, high[q + 2]);
      c += many[i];
      cost[i] = c ? c * area(b0 - a0, b1 - a1, b2 - a2) : Infinity;
    }
    a0 = a1 = a2 = Infinity;
    b0 = b1 = b2 = -Infinity;
    c = 0;
    let best = Infinity,
      at = -1;
    for (let i = BINS - 1; i > 0; i--) {
      const q = i * 3;
      a0 = Math.min(a0, low[q]); a1 = Math.min(a1, low[q + 1]); a2 = Math.min(a2, low[q + 2]);
      b0 = Math.max(b0, high[q]); b1 = Math.max(b1, high[q + 1]); b2 = Math.max(b2, high[q + 2]);
      c += many[i];
      const s = c ? cost[i - 1] + c * area(b0 - a0, b1 - a1, b2 - a2) : Infinity;
      if (s < best) {
        best = s;
        at = i;
      }
    }
    if (at > 0) {
      let i = lo,
        j = hi - 1;
      while (i <= j) {
        const q = order[i] * 6;
        if ((((box[q + axis] + box[q + 3 + axis] - from) * k) | 0) < at) i++;
        else {
          const t = order[i];
          order[i] = order[j];
          order[j--] = t;
        }
      }
      if (i > lo && i < hi) mid = i;
    }
  }
  split(lo, mid);
  split(mid, hi);
  out[o + 3] = base + next;
}

// boxes: по 6 чисел на предмет (менший кут, більший кут). Пише вузли в nodes, починаючи з first,
// а в list — у якому порядку лежать предмети. Листок тримає не більше size предметів. Повертає кількість вузлів.
export function grow(boxes, n, size, nodes, first, list) {
  box = boxes;
  out = nodes;
  order = list;
  leaf = size;
  base = first;
  next = 0;
  for (let i = 0; i < n; i++) order[i] = i;
  if (!n) return 0;
  split(0, n);
  for (let i = 0; i < next; i++) if (out[(first + i) * 8 + 3] === first + next) out[(first + i) * 8 + 3] = END;
  return next;
}
