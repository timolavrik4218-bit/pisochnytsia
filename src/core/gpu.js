// Яка відеокарта насправді малює гру.
import { EXE } from './exe.js';

// Із «ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU (0x000025A2) Direct3D11 …)» лишає тільки назву.
export function gpuName(raw) {
  const m = /^ANGLE \([^,]*, *(.*)\)$/.exec(raw);
  return (m ? m[1] : raw)
    .replace(/^ANGLE Metal Renderer: */, '')
    .replace(/,? *(\(0x[0-9a-f]+\)|Direct3D|OpenGL|Vulkan|D3D1|Unspecified Version|\/PCIe).*$/i, '')
    .replace(/\((TM|R)\)/gi, '')
    .replace(/ +/g, ' ')
    .trim();
}

export const soft = (raw) => /swiftshader|llvmpipe|basic render|software/i.test(raw);

// Вбудована в процесор: на ноутбуці поруч часто є потужніша.
export const weak = (name) => /intel(?!.*\barc\b)/i.test(name) || /radeon (graphics|vega|\d{3}m\b)/i.test(name);

const WHERE = 'Параметри Windows → Система → Дисплей → Графіка';

export function gpuText(gl) {
  let raw = '';
  try {
    const x = gl.getExtension('WEBGL_debug_renderer_info');
    raw = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  } catch (e) {
    // браузер приховує назву
  }
  if (!raw) return '';
  if (soft(raw)) return 'Гру малює процесор, тому вона повільна. Увімкни в налаштуваннях браузера апаратне прискорення.';
  const like = / or similar$/.test(raw), // так Firefox приховує точну модель
    name = gpuName(raw.replace(/, or similar$/, ''));
  if (!name) return '';
  const own = 'Гру малює ' + name + (like ? ' або схожа відеокарта.' : '.');
  if (!weak(name) || !/Windows/.test(navigator.userAgent)) return own;
  return EXE
    ? own + ' Це вбудована відеокарта. Якщо в ноутбуці є потужніша, перевір, чи її не вимкнено у Windows.'
    : own + ` Це вбудована відеокарта. Якщо в ноутбуці є потужніша, відкрий ${WHERE}, вибери свій браузер, постав «Висока продуктивність» і перезапусти його.`;
}
