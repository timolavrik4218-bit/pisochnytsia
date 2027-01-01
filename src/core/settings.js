// Налаштування гравця, що зберігаються в localStorage (pis_set).

export const SET = { sens: 1, fov: 65, fps: false, slow: false, tod: 0, weather: 0, wind: 0, input: 0, cap: 0, vol: 80, mus: 40, px: 1 };

try {
  Object.assign(SET, JSON.parse(localStorage.getItem('pis_set') || '{}'));
} catch (e) {}

// Гру закрили посеред хуртовини: повертаємо погоду й вітер, які були до неї.
if (Array.isArray(SET.storm)) {
  [SET.wind, SET.weather] = SET.storm;
  delete SET.storm;
}

// Обмеження FPS; 0 — без обмеження, тобто з частотою екрана.
export const CAPS = [30, 60, 120, 144, 0];

if (!CAPS.includes(SET.cap)) SET.cap = 0;

if (!(SET.tod >= 0 && SET.tod <= 4)) SET.tod = 0;

export const saveSet = () => {
  try {
    localStorage.setItem('pis_set', JSON.stringify(SET));
  } catch (e) {}
};
