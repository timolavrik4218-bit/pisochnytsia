// Налаштування гравця, що зберігаються в localStorage (pis_set).

export const SET = { sens: 1, fov: 65, fps: false, slow: false, tod: 0, weather: 0, wind: 0, input: 0 };

try {
  Object.assign(SET, JSON.parse(localStorage.getItem('pis_set') || '{}'));
} catch (e) {}

if (!(SET.tod >= 0 && SET.tod <= 4)) SET.tod = 0;

export const saveSet = () => {
  try {
    localStorage.setItem('pis_set', JSON.stringify(SET));
  } catch (e) {}
};
