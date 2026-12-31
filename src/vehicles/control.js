// Вхід у керування технікою та вихід.
import { S } from '../core/state.js';
import { engStart, engStop, snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { stand } from '../game/seat.js';
import { walk } from '../game/walk.js';
import { mpClaim } from '../multiplayer/room.js';
import { lz } from '../tools/beams.js';
import { dropGrab } from '../tools/grab.js';
import { updMats } from '../ui/build-bar.js';
import { renderHot, showHint } from '../ui/hotbar.js';
import { closeSheets } from '../ui/panels.js';
import { ground } from '../world/terrain.js';

export function control(e) {
  if (e.dead_ > performance.now()) return toast('Техніка ще не отямилася від імпульсу');
  stand(0);
  mpClaim(e);
  if (e.kind === 'Дрон' && !e.on) e.on = true;
  S.ctl = e;
  e.look = 0;
  dropGrab();
  S.hold = null;
  lz.visible = false;
  updMats();
  snd('doorOpen', { vol: 0.5 });
  if (e.engF) engStart(e.kind);
  closeSheets();
  $('#hot').style.display = 'none';
  document.body.classList.add('drive');
  const bar = $('#dbar');
  bar.innerHTML = '';
  for (const [n, f, red] of e.buttons) {
    const b = document.createElement('button');
    b.className = 'pill' + (red ? ' red' : '');
    b.textContent = n;
    b.onclick = f;
    bar.append(b);
  }
  bar.style.display = 'flex';
  $('#cross').style.display = 'none';
  showHint(e.ctlHint || '');
  $('#mode').textContent = e.kind;
}

export function exitCtl() {
  engStop();
  const e = S.ctl;
  S.ctl = null;
  if (e) {
    snd('doorClose', { vol: 0.6 });
    S.yaw = e.getYaw ? e.getYaw() : e.yaw;
    S.pitch = -0.25;
    if (walk) {
      const q = e.parts[0].body.position;
      walk.b.position.set(q.x + Math.cos(S.yaw) * 2, q.y + 0.6, q.z - Math.sin(S.yaw) * 2);
      walk.b.position.y = Math.max(walk.b.position.y, ground(walk.b.position.x, walk.b.position.z) + 0.45);
      walk.b.velocity.set(0, 0, 0);
    }
  }
  $('#hot').style.display = '';
  document.body.classList.remove('drive');
  $('#dbar').style.display = 'none';
  $('#cross').style.display = '';
  $('#mode').textContent = walk ? 'Ходьба' : 'Вільна камера';
  renderHot();
}
