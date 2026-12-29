// Приклад: батут і метеорит
api.addEntity('Батут', p => {
  const e = api.box({name:'Батут', size:[3,0.3,3], pos:{x:p.x, y:p.y+0.2, z:p.z}, color:0x2ecc71, mass:0});
  e.parts[0].body.addEventListener('collide', ev => {
    if (ev.body.mass > 0) ev.body.velocity.y = 14;
  });
  return e;
}, 0x2ecc71);

api.addTool('Метеорит', hit => {
  if (!hit) return;
  const p = hit.point;
  const m = api.ball({name:'Метеорит', r:0.6, pos:{x:p.x, y:p.y+30, z:p.z}, tex:'concrete', mass:40});
  m.power = 1.6;
  m.parts[0].body.velocity.y = -25;
  m.parts[0].body.addEventListener('collide', () => { m.boom = true; });
}, 'Метеорит: торкнись землі, туди він і впаде.');

api.toast('Плагін «Батут і метеорит» увімкнено. Шукай їх в інвентарі.');
