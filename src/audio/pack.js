// Свій набір звуків гравця. Файли лежать лише в IndexedDB цього браузера: ні на сайт, ні до друзів вони не йдуть.
import { NAMES } from './names.js';

const EXT = /\.(mp3|ogg|oga|wav|m4a|aac|flac|opus|webm)$/i,
  MAX = 150e6; // байтів на весь набір

/* Сховище: один запис — увесь набір, [[назва, Blob], …] */

function db(mode, run) {
  return new Promise((ok, no) => {
    const o = indexedDB.open('pis_sounds', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('pack');
    o.onerror = () => no(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction('pack', mode),
        q = run(t.objectStore('pack'));
      t.oncomplete = () => {
        o.result.close();
        ok(q.result);
      };
      t.onabort = t.onerror = () => {
        o.result.close();
        no(t.error);
      };
    };
  });
}

export const readPack = () => db('readonly', (s) => s.get('files')).then((l) => l || []);
export const writePack = (list) => db('readwrite', (s) => s.put(list, 'files'));
export const wipePack = () => db('readwrite', (s) => s.delete('files'));

/* Архів */

async function inflate(blob) {
  return new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
}

// Звукові файли з zip: [[шлях, Blob], …].
async function unzip(file) {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 66000)).arrayBuffer());
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip');
  const count = tail.getUint16(e + 10, true),
    size = tail.getUint32(e + 12, true),
    from = tail.getUint32(e + 16, true),
    dir = new DataView(await file.slice(from, from + size).arrayBuffer()),
    out = [];
  let p = 0,
    total = 0;
  for (let i = 0; i < count && p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50; i++) {
    const how = dir.getUint16(p + 10, true),
      packed = dir.getUint32(p + 20, true),
      full = dir.getUint32(p + 24, true),
      n = dir.getUint16(p + 28, true),
      at = dir.getUint32(p + 42, true),
      name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, n));
    p += 46 + n + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
    if (!EXT.test(name) || /(^|\/)(__MACOSX|\._)/.test(name) || (how !== 0 && how !== 8) || !keyOf(name)) continue;
    total += full;
    if (total > MAX) throw new Error('size');
    const head = new DataView(await file.slice(at, at + 30).arrayBuffer()),
      body = at + 30 + head.getUint16(26, true) + head.getUint16(28, true),
      raw = file.slice(body, body + packed);
    out.push([name, how ? await inflate(raw) : raw]);
  }
  return out;
}

/* Назви */

const KNOWN = new Map(NAMES.map((k) => [k.toLowerCase(), k]));

// «sounds/stepGrass2.ogg» → stepGrass. Невідомі назви → null.
export function keyOf(path) {
  const n = path.split('/').pop().replace(EXT, '').trim().toLowerCase();
  return KNOWN.get(n) || KNOWN.get(n.replace(/[ _-]*\(?\d+\)?$/, '')) || null;
}

// Файли з будь-якими назвами для одного звуку: [[name, Blob], …] або null, якщо це не звуки.
export function asFiles(name, files) {
  const l = files.filter((f) => EXT.test(f.name) || /^audio\//.test(f.type));
  if (!l.length || l.reduce((s, f) => s + f.size, 0) > MAX) return null;
  return l.map((f) => [name, new Blob([f])]);
}

// Вибрані файли (zip чи окремі звуки зі знайомими назвами) → [[назва, Blob], …].
export async function openFiles(files) {
  const list = [];
  let total = 0;
  for (const f of files) {
    if (/\.zip$/i.test(f.name) || /zip/.test(f.type)) {
      for (const [n, b] of await unzip(f)) list.push([keyOf(n), new Blob([b])]);
    } else if (EXT.test(f.name) && keyOf(f.name)) list.push([keyOf(f.name), new Blob([f])]);
  }
  for (const [, b] of list) total += b.size;
  if (total > MAX) throw new Error('size');
  return list;
}
