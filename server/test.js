// Перевірка сервера кімнат: node test.js [адреса]. Без адреси запускає власний сервер на порту 8799.
import assert from 'node:assert/strict';
import WebSocket from 'ws';

let url = process.argv[2];
if (!url) {
  process.env.PORT = '8799';
  await import('./index.js');
  url = 'ws://localhost:8799';
}
const ORIGIN = 'https://pisochnytsia.onrender.com';
const code = 'T' + Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, 'X');

function client(join, origin = ORIGIN) {
  const ws = new WebSocket(url, { origin }),
    got = [],
    waits = [];
  ws.on('message', (d) => {
    got.push(JSON.parse(d));
    for (const w of waits.splice(0)) w();
  });
  ws.on('error', () => {});
  const closed = new Promise((ok) => ws.on('close', ok));
  ws.on('open', () => join && ws.send(JSON.stringify({ k: 'join', ...join })));
  const next = async (f) => {
    const end = Date.now() + 5000;
    for (;;) {
      const m = got.find(f);
      if (m) return m;
      assert.ok(Date.now() < end, 'не дочекались повідомлення');
      await Promise.race([new Promise((ok) => waits.push(ok)), new Promise((ok) => setTimeout(ok, 200))]);
    }
  };
  return { ws, got, next, closed, send: (o) => ws.send(typeof o === 'string' ? o : JSON.stringify(o)) };
}

const a = client({ room: code, create: true });
const hiA = await a.next((m) => m.k === 'hi');
a.send({ k: 'p', p: { mp: 1, n: 'А' } });
await new Promise((ok) => setTimeout(ok, 200));
const b = client({ room: code.toLowerCase() });
const hiB = await b.next((m) => m.k === 'hi');
assert.deepEqual(hiB.peers, [[hiA.me, { mp: 1, n: 'А' }]]);

b.send({ k: 'm', t: 'chat', d: { t: 'привіт' }, id: 'підробка' });
const chat = await a.next((m) => m.t === 'chat');
assert.equal(chat.id, hiB.me, 'автора підписує сервер');
for (const t of ['world', 'link', 'unlink', 'mod', 'ev']) {
  b.send({ k: 'm', t, d: { id: 'x' } });
  await a.next((m) => m.t === t);
}
b.send({ k: 'm', t: 'evil', d: {} });
b.send({ k: 'm', t: 'del', d: { id: 'x' } });
await a.next((m) => m.t === 'del');
assert.ok(!a.got.some((m) => m.t === 'evil'), 'невідомі події не пересилаються');

assert.match((await client({ room: 'НЕМА1' }).next((m) => m.k === 'err')).m, /код/);
assert.match((await client({ room: 'QQQQ9' }).next((m) => m.k === 'err')).m, /немає/);

const more = [];
for (let i = 0; i < 6; i++) {
  more.push(client({ room: code }));
  await more[i].next((m) => m.k === 'hi');
}
assert.match((await client({ room: code }).next((m) => m.k === 'err')).m, /8 гравців/);

const alien = client({ room: code }, 'https://example.com');
await alien.closed;
assert.equal(alien.got.length, 0, 'чужі сайти не підключаються');

more[0].send('не json');
await more[0].closed;
more[1].send(JSON.stringify({ k: 'm', t: 'chat', d: 'x'.repeat(20000) }));
await more[1].closed;
for (let i = 0; i < 1600; i++) more[2].send({ k: 'm', t: 'hello', d: {} });
await more[2].closed;

b.send({ k: 'bye' });
b.send({ k: 'm', t: 'chat', d: { t: 'після виходу' } });
await a.next((m) => m.k === 'out' && m.id === hiB.me);
await b.closed;
assert.ok(!a.got.some((m) => m.t === 'chat' && m.d.t === 'після виходу'), 'після виходу повідомлення не йдуть');
console.log('Сервер: усі перевірки пройдено');
process.exit(0);
