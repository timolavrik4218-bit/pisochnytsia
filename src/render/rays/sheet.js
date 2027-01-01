// Числа для відеокарти: текстура рядками по 1024 точки. Росте, коли місця бракує, а далі шле лише змінені рядки.
import * as THREE from 'three';
import { R } from '../renderer.js';

const W = 1024;

export class Sheet {
  constructor(rows) {
    this.make(rows);
  }

  make(rows) {
    const old = this.data;
    this.data = new Float32Array(rows * W * 4);
    if (old) this.data.set(old);
    if (this.tex) this.tex.dispose();
    this.rows = rows;
    this.tex = new THREE.DataTexture(this.data, W, rows, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    this.fresh = true;
    this.parts = []; // змінені рядки: від якого до якого
  }

  // Щоб умістилося стільки точок.
  fit(points) {
    if (points <= this.rows * W) return;
    let n = this.rows;
    while (n * W < points) n *= 2;
    this.make(n);
  }

  // Точки від a до b змінилися.
  touch(a, b) {
    if (b <= a) return;
    const lo = Math.floor(a / W),
      hi = Math.ceil(b / W),
      p = this.parts[this.parts.length - 1];
    if (p && lo <= p[1] && hi >= p[0]) {
      p[0] = Math.min(p[0], lo);
      p[1] = Math.max(p[1], hi);
    } else this.parts.push([lo, hi]);
  }

  send() {
    if (this.fresh) {
      R.initTexture(this.tex);
      this.fresh = false;
    } else if (this.parts.length) {
      const gl = R.getContext(),
        s = R.state;
      s.activeTexture(gl.TEXTURE0);
      s.bindTexture(gl.TEXTURE_2D, R.properties.get(this.tex).__webglTexture);
      s.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      s.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      s.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      for (const [lo, hi] of this.parts) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, lo, W, hi - lo, gl.RGBA, gl.FLOAT, this.data.subarray(lo * W * 4, hi * W * 4));
      s.unbindTexture();
    }
    this.parts.length = 0;
  }

  // Звільняє пам'ять відеокарти. Числа лишаються, тож потім їх досить надіслати знову.
  free() {
    this.tex.dispose();
    this.fresh = true;
  }
}
