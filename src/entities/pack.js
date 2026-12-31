// Збирає великий набір предметів для каталогу.
import { ARMS, ARMS_X } from './arms.js';
import { BEASTS, BEASTS_X } from './beasts.js';
import { FOOD, FOOD_X } from './food.js';
import { HOME, HOME_X } from './home.js';
import { LOGIC, LOGIC_X } from './logic.js';
import { PLAY, PLAY_X } from './play.js';
import { YARD, YARD_X } from './yard.js';
import { FLEET } from '../vehicles/fleet.js';

const row = ([id, name, vis, make]) => ({ id, name, vis, make: (p) => make(p) });

export const PACK = [...HOME, ...FOOD, ...YARD, ...PLAY, ...BEASTS, ...FLEET, ...LOGIC, ...ARMS].map(row);

export const PACK_X = {};
for (const x of [HOME_X, FOOD_X, YARD_X, PLAY_X, BEASTS_X, LOGIC_X, ARMS_X]) for (const k in x) PACK_X[k] = { make: (p) => x[k](p) };

const ids = (l) => l.map((x) => x[0]);

export const G_HOME = ids(HOME),
  G_FOOD = ids(FOOD),
  G_YARD = ids(YARD),
  G_PLAY = ids(PLAY).slice(0, 12),
  G_MUSIC = ids(PLAY).slice(12),
  G_BEASTS = ids(BEASTS),
  G_FLEET = ids(FLEET),
  G_LOGIC = ids(LOGIC),
  G_ARMS = ids(ARMS).slice(0, 9),
  G_NATURE = ids(ARMS).slice(9);
