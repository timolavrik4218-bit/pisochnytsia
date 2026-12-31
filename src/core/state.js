// Спільний змінний стан гри (те, що змінюють різні модулі).
export const S = {
  curGrp: 0,
  grpN: 0,
  score: 0,
  hold: null,
  pick1: null,
  yaw: 0,
  pitch: -0.18,
  dpitch: -0.25,
  ctl: null,
  grab: null,
  shake: 0,
  cycT: 0.05,
  msHudT: 0,
  lookT: 0,
  roll: 0, // нахил голови після порталу
  eye: null, // зсув очей після порталу, поки вирівнюється
};
