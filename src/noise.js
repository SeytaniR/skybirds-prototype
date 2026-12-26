(function (SB) {
  'use strict';

  /**
   * Seeded PRNG (mulberry32). Returns floats in [0, 1).
   */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Deterministic integer hash for chunk/world coordinates.
   */
  function hashCoords(x, y, seed) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }

  function stringToSeed(str) {
    if (typeof str === 'number') return str >>> 0;
    const s = String(str || 'ALBATROZ');
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  // Gradient table for 2D Simplex Noise
  const GRAD2 = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]
  ];
  const F2 = 0.5 * (Math.sqrt(3) - 1);
  const G2 = (3 - Math.sqrt(3)) / 6;

  class Simplex2D {
    constructor(seed = 1337) {
      this.seed = seed >>> 0;
      const rng = mulberry32(this.seed);
      const p = new Uint8Array(256);
      for (let i = 0; i < 256; i++) p[i] = i;
      for (let i = 255; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = p[i];
        p[i] = p[j];
        p[j] = tmp;
      }
      this.perm = new Uint8Array(512);
      this.permMod12 = new Uint8Array(512);
      for (let i = 0; i < 512; i++) {
        this.perm[i] = p[i & 255];
        this.permMod12[i] = this.perm[i] % 12;
      }
    }

    /**
     * Returns noise in approximately [-1, 1].
     */
    noise(xin, yin) {
      const perm = this.perm;
      const permMod12 = this.permMod12;

      const s = (xin + yin) * F2;
      const i = Math.floor(xin + s);
      const j = Math.floor(yin + s);
      const t = (i + j) * G2;
      const X0 = i - t;
      const Y0 = j - t;
      const x0 = xin - X0;
      const y0 = yin - Y0;

      let i1, j1;
      if (x0 > y0) {
        i1 = 1; j1 = 0;
      } else {
        i1 = 0; j1 = 1;
      }

      const x1 = x0 - i1 + G2;
      const y1 = y0 - j1 + G2;
      const x2 = x0 - 1 + 2 * G2;
      const y2 = y0 - 1 + 2 * G2;

      const ii = i & 255;
      const jj = j & 255;

      let n0 = 0, n1 = 0, n2 = 0;

      let t0 = 0.5 - x0 * x0 - y0 * y0;
      if (t0 >= 0) {
        t0 *= t0;
        const g = GRAD2[permMod12[ii + perm[jj]]];
        n0 = t0 * t0 * (g[0] * x0 + g[1] * y0);
      }

      let t1 = 0.5 - x1 * x1 - y1 * y1;
      if (t1 >= 0) {
        t1 *= t1;
        const g = GRAD2[permMod12[ii + i1 + perm[jj + j1]]];
        n1 = t1 * t1 * (g[0] * x1 + g[1] * y1);
      }

      let t2 = 0.5 - x2 * x2 - y2 * y2;
      if (t2 >= 0) {
        t2 *= t2;
        const g = GRAD2[permMod12[ii + 1 + perm[jj + 1]]];
        n2 = t2 * t2 * (g[0] * x2 + g[1] * y2);
      }

      return 70 * (n0 + n1 + n2);
    }

    /**
     * Fractional Brownian motion normalized to roughly [0, 1].
     */
    fbm2D(x, y, octaves = 4, lacunarity = 2.02, gain = 0.5) {
      let sum = 0;
      let amp = 0.5;
      let freq = 1;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        sum += amp * (this.noise(x * freq, y * freq) * 0.5 + 0.5);
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return sum / norm;
    }

    /**
     * Ridged multifractal noise in [0, 1], great for cliff spines and alpine peaks.
     */
    ridged2D(x, y, octaves = 4, lacunarity = 2.08, gain = 0.52) {
      let sum = 0;
      let amp = 0.5;
      let freq = 1;
      let weight = 1;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        let n = 1 - Math.abs(this.noise(x * freq, y * freq));
        n = n * n * weight;
        weight = Math.max(0.15, Math.min(1, n * 1.8));
        sum += n * amp;
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return Math.min(1, Math.max(0, sum / norm));
    }

    /**
     * Domain warping offsets to make infinite coastlines feel hand-painted.
     */
    warp2D(x, y, strength = 1.0) {
      const qx = this.noise(x + 5.2, y + 1.3) * strength;
      const qy = this.noise(x - 3.7, y + 9.2) * strength;
      return [qx, qy];
    }
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function lerpColor(c1, c2, t) {
    return [
      Math.round(c1[0] + (c2[0] - c1[0]) * t),
      Math.round(c1[1] + (c2[1] - c1[1]) * t),
      Math.round(c1[2] + (c2[2] - c1[2]) * t)
    ];
  }

  SB.Noise = {
    mulberry32,
    hashCoords,
    stringToSeed,
    Simplex2D,
    clamp,
    lerp,
    smoothstep,
    lerpColor
  };
})(window.Skybirds = window.Skybirds || {});
