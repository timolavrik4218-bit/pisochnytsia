// З'єднання з власним сервером кімнат (папка server/). Має той самий вигляд, що й кімната Claude.
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

const HTTP =
  import.meta.env.VITE_MP_SERVER || (local ? 'http://localhost:8787' : 'https://pisochnytsia-server.onrender.com');

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Безкоштовний сервер засинає без гравців і прокидається до хвилини.
async function wake(onSlow) {
  const t0 = Date.now(),
    slow = setTimeout(onSlow, 2500);
  try {
    while (Date.now() - t0 < 100000) {
      try {
        const r = await fetch(HTTP + '/health', { cache: 'no-store', signal: AbortSignal.timeout(30000) });
        if (r.ok) return;
      } catch (e) {}
      await wait(2000);
    }
  } finally {
    clearTimeout(slow);
  }
  throw new Error('Сервер не відповідає. Спробуй ще раз трохи згодом');
}

// Сервер відключає гравця, від якого за 5 секунд прийшло понад 2 МБ або 1500 повідомлень.
// Тому зайве чекає в черзі: за будь-які 5 секунд виходить не більше, ніж BURST + 5 · RATE.
const RATE = [240e3, 180], // символів і повідомлень за секунду
  BURST = [700e3, 500];

function lane(ws) {
  const q = [],
    left = [...BURST];
  let t = performance.now(),
    timer = 0;
  const pump = () => {
    const now = performance.now();
    for (const i of [0, 1]) left[i] = Math.min(BURST[i], left[i] + (RATE[i] * (now - t)) / 1000);
    t = now;
    while (q.length && left[0] > 0 && left[1] >= 1) {
      const s = q.shift();
      left[0] -= s.length;
      left[1]--;
      if (ws.readyState === 1) ws.send(s);
    }
    if (q.length && !timer)
      timer = setTimeout(() => {
        timer = 0;
        pump();
      }, 50);
  };
  return {
    size: () => q.length,
    // first — поза чергою: місце гравця швидко застаріває.
    put(o, first) {
      const s = JSON.stringify(o);
      if (first) q.unshift(s);
      else q.push(s);
      pump();
      return Promise.resolve();
    },
  };
}

export async function openRoom(code, create, { onSlow, onLost }) {
  await wake(onSlow);
  const ws = new WebSocket(HTTP.replace(/^http/, 'ws'));
  const on = new Map(),
    peers = new Map();
  let me = null,
    onPeers = () => {},
    closing = false;

  const { put, size } = lane(ws);
  const room = {
    peers: () => [...peers.values()],
    on: (t, f) => on.set(t, f),
    onPeers: (f) => (onPeers = f),
    emit(t, d) {
      // На повільному зв'язку пропускаємо проміжні позиції, щоб не відставати.
      if (t === 'st' && (ws.bufferedAmount > 300000 || size() > 60)) return Promise.resolve();
      return put({ k: 'm', t, d });
    },
    presence(p) {
      peers.get(me).presence = p;
      return put({ k: 'p', p }, true);
    },
    close() {
      closing = true;
      bye();
    },
  };
  // Закриту вкладку друзі мають побачити одразу. Якщо сторінка повернеться з історії, гра під'єднається знову.
  const bye = () => {
    if (ws.readyState === 1) ws.send(JSON.stringify({ k: 'bye' }));
    ws.close();
  };
  addEventListener('pagehide', bye);
  const add = (peer, presence) => {
    const p = { peer, isMe: peer === me, sameTab: peer === me, presence: presence || {} };
    peers.set(peer, p);
    return p;
  };

  return new Promise((ok, no) => {
    const stop = (text) => {
      clearTimeout(tm);
      closing = true;
      ws.close();
      no(new Error(text));
    };
    const tm = setTimeout(() => stop('Не вдалося з’єднатися із сервером'), 20000);
    ws.onopen = () => put({ k: 'join', room: code, create });
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.k === 'hi') {
        clearTimeout(tm);
        me = m.me;
        add(me);
        for (const [id, p] of m.peers) add(id, p);
        ok(room);
      } else if (m.k === 'err') stop(m.m);
      else if (m.k === 'p') {
        const p = peers.get(m.id) || add(m.id),
          fresh = !p.presence.mp && m.p.mp;
        p.presence = m.p;
        if (fresh) onPeers({ joined: [p], left: [] });
      } else if (m.k === 'out') {
        const p = peers.get(m.id);
        if (p) {
          peers.delete(m.id);
          onPeers({ joined: [], left: [p] });
        }
      } else if (m.k === 'm') {
        const f = on.get(m.t);
        if (f) f({ peer: m.id, isMe: false, sameTab: false, data: m.d });
      }
    };
    ws.onclose = () => {
      clearTimeout(tm);
      removeEventListener('pagehide', bye);
      if (closing) return;
      if (me) onLost();
      else no(new Error('Не вдалося з’єднатися із сервером'));
    };
  });
}
