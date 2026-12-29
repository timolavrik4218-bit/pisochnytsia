// Сервер спільної гри: тримає кімнати й пересилає повідомлення між гравцями. Світ не зберігає.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';

const PORT = process.env.PORT || 8787;
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://pisochnytsia.onrender.com')
  .split(',')
  .map((s) => s.trim());
const MAX_PLAYERS = 8,
  MAX_ROOMS = 200,
  MAX_CLIENTS = 400,
  BYTES_PER_SEC = 400_000,
  MSGS_PER_SEC = 300;
const EVENTS = new Set([
  'ents',
  'st',
  'own',
  'del',
  'boom',
  'hello',
  'chat',
  'world',
  'link',
  'unlink',
  'mod',
  'ev',
]);
const CODE = /^[A-Z0-9]{4,8}$/;

const okOrigin = (o) => ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o || '');

const rooms = new Map(); // код → Map(id → ws)

const http = createServer((req, res) => {
  if (req.url === '/' || req.url === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' });
    res.end('ok');
  } else res.writeHead(404).end();
});

const wss = new WebSocketServer({
  server: http,
  maxPayload: 16 * 1024,
  verifyClient: ({ origin }) => okOrigin(origin) && wss.clients.size < MAX_CLIENTS,
});

const send = (ws, s) => ws.readyState === 1 && ws.send(s);

function others(ws, o, dropIfSlow) {
  const s = JSON.stringify(o);
  for (const [id, w] of ws.room) {
    if (id === ws.id || (dropIfSlow && w.bufferedAmount > 500_000)) continue;
    send(w, s);
  }
}

function fail(ws, m) {
  send(ws, JSON.stringify({ k: 'err', m }));
  ws.close();
}

function join(ws, m) {
  const code = typeof m.room === 'string' ? m.room.toUpperCase() : '';
  if (!CODE.test(code)) return fail(ws, 'Неправильний код кімнати');
  let room = rooms.get(code);
  if (!room) {
    if (!m.create) return fail(ws, 'Кімнати ' + code + ' немає. Перевір код або попроси друга створити нову');
    if (rooms.size >= MAX_ROOMS) return fail(ws, 'Зараз забагато кімнат. Спробуй пізніше');
    rooms.set(code, (room = new Map()));
  }
  if (room.size >= MAX_PLAYERS) return fail(ws, 'У кімнаті вже ' + MAX_PLAYERS + ' гравців');
  ws.id = randomBytes(5).toString('hex');
  ws.code = code;
  ws.room = room;
  send(ws, JSON.stringify({ k: 'hi', me: ws.id, peers: [...room].map(([id, w]) => [id, w.pres || {}]) }));
  room.set(ws.id, ws);
}

function leave(ws) {
  const room = ws.room;
  if (!room) return;
  room.delete(ws.id);
  others(ws, { k: 'out', id: ws.id });
  ws.room = null;
  if (!room.size) rooms.delete(ws.code);
}

function flood(ws, size) {
  const now = Date.now();
  if (now - ws.t0 > 5000) {
    ws.t0 = now;
    ws.bytes = ws.msgs = 0;
  }
  ws.bytes += size;
  ws.msgs++;
  return ws.bytes > BYTES_PER_SEC * 5 || ws.msgs > MSGS_PER_SEC * 5;
}

wss.on('connection', (ws) => {
  Object.assign(ws, { alive: true, t0: Date.now(), bytes: 0, msgs: 0 });
  const late = setTimeout(() => ws.id || ws.terminate(), 10_000);
  ws.on('pong', () => (ws.alive = true));
  ws.on('error', () => {});
  ws.on('message', (raw, binary) => {
    if (binary || flood(ws, raw.length)) return ws.close(1008);
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return ws.close(1003);
    }
    if (!m || typeof m !== 'object') return;
    if (!ws.id) {
      if (m.k === 'join') join(ws, m);
    } else if (!ws.room) return;
    else if (m.k === 'bye') {
      // Проксі хостингу повідомляє про закриті з'єднання із запізненням, тому гра прощається сама.
      leave(ws);
      ws.close();
    } else if (m.k === 'p' && m.p && typeof m.p === 'object' && raw.length < 600) {
      ws.pres = m.p;
      others(ws, { k: 'p', id: ws.id, p: m.p }, !!m.p.mp);
    } else if (m.k === 'm' && EVENTS.has(m.t)) others(ws, { k: 'm', id: ws.id, t: m.t, d: m.d }, m.t === 'st');
  });
  ws.on('close', () => {
    clearTimeout(late);
    leave(ws);
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
}, 25_000);

http.listen(PORT, () => console.log('Сервер кімнат слухає порт ' + PORT));
