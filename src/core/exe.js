// Чи гру запущено з exe. Об'єкт pisExe дає сторінці сама програма (desktop/preload.js);
// у браузері й на телефоні його немає, тож те, що працює лише в exe, там не з'являється.
const E = window.pisExe;

export const EXE = E && typeof E.v === 'string' ? E : null;
