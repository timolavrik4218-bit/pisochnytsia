// Точка входу: ініціалізація та стартова сцена.
import './styles/main.css';
import './render/legacy-look.js';
import { CANNON } from './physics/cannon.js';
import { applyDevice, pc } from './core/device.js';
import { $, toast } from './core/dom.js';
import { SET } from './core/settings.js';
import { SP, place } from './entities/catalog.js';
import { boxEnt, ents, hist } from './entities/core.js';
import { initSound } from './audio/scene.js';
import { startAuto } from './game/autosave.js';
import { frame } from './game/loop.js';
import { startEngine } from './physics/engine.js';
import { addLink } from './physics/links.js';
import { BUILTIN, plugins, runPlugin } from './plugins/plugins.js';
import { setTOD } from './render/environment.js';
import { setFlash } from './render/flashlight.js';
import { warm } from './render/lights.js';
import { MT } from './render/materials.js';
import { hiQ, setQ } from './render/quality.js';
import { cam } from './render/renderer.js';
import { setWeather } from './render/weather.js';
import { renderMats } from './ui/build-bar.js';
import { renderHot } from './ui/hotbar.js';
import { makeIcons } from './ui/icons.js';
import { applyView } from './ui/menu.js';
import { initSounds } from './ui/sounds.js';
import { setMap } from './world/map.js';
import { initForest } from './world/forest.js';
import { init as initEvents } from './world/events.js';
import { init as initHotbar } from './ui/hotbar.js';
import { init as initInput } from './ui/input.js';
import { init as initPlugins } from './plugins/plugins.js';
import { init as initPanels } from './ui/panels.js';
import { init as initMenu } from './ui/menu.js';
import { init as initColor } from './ui/color.js';
import { init as initRoom } from './multiplayer/room.js';
import { init as initExtras } from './ui/extras.js';
import { init as initQuality } from './render/quality.js';

applyDevice();
initEvents();
initHotbar();
initInput();
initPlugins();
initPanels();
initMenu();
initColor();
initRoom();
initQuality();
initExtras();
initSound();
initSounds();

initForest();
makeIcons(SP);
cam.position.set(0, 3.2, 12);
setQ(hiQ);
setTOD(SET.tod);
applyView();
setWeather(SET.weather || 0);
if (SET.map) setMap(true);
renderMats();
if (SET.flash) setFlash(true);

// Сцена для першого запуску.
function firstScene() {
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3 - i; j++)
      boxEnt('Ящик', [1, 1, 1], { x: -5 + j + i * 0.5, y: 0.55 + i * 1.02, z: -6 }, MT.crate, 10).sid = 'crate';
  place('xbarrel', new CANNON.Vec3(-1, 0, -7));
  place('xbarrel', new CANNON.Vec3(0.2, 0, -7.4));
  place('barrel', new CANNON.Vec3(2, 0, -6));
  place('ragdoll', new CANNON.Vec3(4, 0, -4));
  place('rocket', new CANNON.Vec3(6, 0.4, -12));
  place('drone', new CANNON.Vec3(-3, 0, 2));
  place('car', new CANNON.Vec3(6, 0, 3));
  place('ball', new CANNON.Vec3(12, 3.5, -4));
  place('tramp', new CANNON.Vec3(-3, 0, -12));
  place('plane', new CANNON.Vec3(30, 0, -4));
  place('heli', new CANNON.Vec3(-26, 0, -14));
  place('goal', new CANNON.Vec3(16, 0, -20));
  place('dog', new CANNON.Vec3(1, 0, 8));
  place('tank', new CANNON.Vec3(-28, 0, 4));
  place('pool', new CANNON.Vec3(-17, 0, 22));
  place('target', new CANNON.Vec3(0, 0, -20));
  place('chicken', new CANNON.Vec3(3, 0, 6));
  place('chicken', new CANNON.Vec3(4, 0, 7));
  place('chicken', new CANNON.Vec3(2, 0, 7.5));
  place('robot', new CANNON.Vec3(-2, 0, 9));
  place('pump', new CANNON.Vec3(-7, 0, 9));
  place('canister', new CANNON.Vec3(-5.6, 0, 9.4));
  place('glass', new CANNON.Vec3(-12, 0, 0));
  place('fan', new CANNON.Vec3(10, 0, 6));
  place('turret', new CANNON.Vec3(9, 0, -8));
  {
    const cr = place('crate', new CANNON.Vec3(-9, 0, -2));
    const bl = place('balloon', new CANNON.Vec3(-9, 3.5, -2));
    addLink(
      'balloon',
      { ent: bl, part: 0 },
      { ent: cr, part: 0 },
      new CANNON.DistanceConstraint(bl.parts[0].body, cr.parts[0].body, 3),
      null,
    );
    place('balloon', new CANNON.Vec3(-9.6, 3.5, -2.4));
    const b2 = ents[ents.length - 1];
    addLink(
      'balloon',
      { ent: b2, part: 0 },
      { ent: cr, part: 0 },
      new CANNON.DistanceConstraint(b2.parts[0].body, cr.parts[0].body, 3),
      null,
    );
  }
}

for (const pl of [...BUILTIN, ...plugins])
  if (pl.on !== false) {
    const e = runPlugin(pl);
    if (e) toast(pl.name + ': ' + e);
  }
// Після плагінів: у збереженій сцені можуть бути їхні предмети.
const back = startAuto(firstScene);
hist.length = 0;
renderHot();
$('#load').remove();
toast(
  back
    ? 'Продовжуємо з того самого місця'
    : pc()
    ? 'Клацни, щоб керувати мишею. Права кнопка на дроні чи машині садить за кермо'
    : 'Вибери «Дію» (клітинка 2) і торкнись дрона чи машини',
);
warm();
startEngine();
requestAnimationFrame(frame);
