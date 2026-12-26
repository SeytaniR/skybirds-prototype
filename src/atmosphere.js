(function (SB) {
  'use strict';

  const { clamp } = SB.Noise;

  /**
   * Deterministic cloud cell generator for infinite parallax skies.
   */
  function cellRand(ix, iy, salt) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 1274126177);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  class Atmosphere {
    constructor(seed = 1337) {
      this.seed = seed >>> 0;
      this.motes = [];
      for (let i = 0; i < 42; i++) {
        this.motes.push({
          x: Math.random(),
          y: Math.random(),
          size: 1.0 + Math.random() * 1.9,
          alpha: 0.16 + Math.random() * 0.28,
          depth: 0.6 + Math.random() * 0.9
        });
      }
      this.lastX = 0;
      this.lastY = 0;
    }

    setSeed(seed) {
      this.seed = seed >>> 0;
    }

    /**
     * Draw soft dappled cloud shadows cast directly onto terrain (1.0x world space).
     */
    drawCloudShadows(ctx, camX, camY, viewW, viewH, zoom, time) {
      const cell = 540;
      const windX = time * 14;
      const windY = time * 5.5;
      const halfW = viewW / (2 * zoom) + 220;
      const halfH = viewH / (2 * zoom) + 220;

      const x0 = Math.floor((camX - windX - halfW) / cell);
      const x1 = Math.floor((camX - windX + halfW) / cell);
      const y0 = Math.floor((camY - windY - halfH) / cell);
      const y1 = Math.floor((camY - windY + halfH) / cell);

      ctx.save();
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          const r = cellRand(cx, cy, this.seed + 19);
          if (r > 0.52) continue;
          const ox = (r * 1.9 % 1) * cell;
          const oy = cellRand(cx, cy, this.seed + 53) * cell;
          const size = 65 + cellRand(cx, cy, this.seed + 89) * 65;

          const wx = cx * cell + ox + windX + 48;
          const wy = cy * cell + oy + windY + 56;
          this._drawCloudShape(ctx, wx, wy, size, 'rgba(14, 28, 46, 0.14)', 0);
        }
      }
      ctx.restore();
    }

    /**
     * Draw sunlit cumulus clouds gliding above the aircraft (1.32x parallax).
     * Automatically fades softly near screen center so the plane always stays crisp.
     */
    drawParallaxClouds(ctx, camX, camY, viewW, viewH, zoom, time, stormIntensity) {
      const storm = stormIntensity || 0;
      const parallax = 1.32;
      const cell = 540;
      const speedMul = 1 + storm * 2.4;
      const windX = time * 18 * speedMul;
      const windY = time * 7 * speedMul;

      const pCamX = camX * parallax;
      const pCamY = camY * parallax;
      const halfW = viewW / 2 + 240;
      const halfH = viewH / 2 + 240;

      const x0 = Math.floor((pCamX - windX - halfW / zoom) / cell);
      const x1 = Math.floor((pCamX - windX + halfW / zoom) / cell);
      const y0 = Math.floor((pCamY - windY - halfH / zoom) / cell);
      const y1 = Math.floor((pCamY - windY + halfH / zoom) / cell);

      const underCol = storm > 0.3 ? 'rgba(20, 42, 30, 0.72)' : 'rgba(136, 152, 186, 0.65)';
      const topCol = storm > 0.3 ? 'rgba(64, 98, 72, 0.88)' : 'rgba(255, 249, 234, 0.92)';
      const rimCol = storm > 0.3 ? 'rgba(128, 216, 118, 0.42)' : 'rgba(255, 253, 246, 0.65)';

      ctx.save();
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          const r = cellRand(cx, cy, this.seed + 19);
          if (r > (0.52 + storm * 0.16)) continue;
          const ox = (r * 1.9 % 1) * cell;
          const oy = cellRand(cx, cy, this.seed + 53) * cell;
          const size = 68 + cellRand(cx, cy, this.seed + 89) * 68;

          const worldPX = cx * cell + ox + windX;
          const worldPY = cy * cell + oy + windY;

          const sx = (worldPX - pCamX) * zoom + viewW * 0.5;
          const sy = (worldPY - pCamY) * zoom + viewH * 0.5;

          const distCenter = Math.hypot(sx - viewW * 0.5, sy - viewH * 0.5);
          const clearFade = clamp((distCenter - 70) / 180, 0.14, 1.0);
          const alpha = clearFade * (0.68 + storm * 0.1);

          ctx.globalAlpha = alpha;
          this._drawCloudShape(ctx, sx + 5 * zoom, sy + 7 * zoom, size * zoom, underCol, r * 10);
          this._drawCloudShape(ctx, sx, sy, size * zoom, topCol, r * 10);
          this._drawCloudShape(ctx, sx - 6 * zoom, sy - 6 * zoom, size * 0.64 * zoom, rimCol, r * 10);
        }
      }
      ctx.restore();
    }

    _drawCloudShape(ctx, x, y, r, color, seedOff) {
      ctx.fillStyle = color;
      const puffs = [
        [x, y, r * 0.50],
        [x - r * 0.42, y + r * 0.12, r * 0.36],
        [x + r * 0.44, y + r * 0.10, r * 0.39],
        [x - r * 0.20, y - r * 0.26, r * 0.37],
        [x + r * 0.22, y - r * 0.22 + Math.sin(seedOff) * r * 0.05, r * 0.34],
        [x - r * 0.02, y + r * 0.22, r * 0.33]
      ];
      ctx.beginPath();
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        ctx.moveTo(p[0] + p[2], p[1]);
        ctx.arc(p[0], p[1], p[2], 0, Math.PI * 2);
      }
      ctx.fill('nonzero');
    }

    /**
     * Draw sunlit dust motes / wind streaks reacting to aircraft velocity.
     */
    drawWindMotes(ctx, viewW, viewH, aircraft, dt) {
      const dx = (aircraft.x - this.lastX) || 0;
      const dy = (aircraft.y - this.lastY) || 0;
      this.lastX = aircraft.x;
      this.lastY = aircraft.y;

      const boostStretch = aircraft.boostHeat;
      const speed = aircraft.speed;

      ctx.save();
      for (let i = 0; i < this.motes.length; i++) {
        const m = this.motes[i];
        m.x -= (dx * m.depth * 1.15) / Math.max(400, viewW);
        m.y -= (dy * m.depth * 1.15) / Math.max(400, viewH);
        // Gentle golden drift
        m.x += Math.sin(dt + i) * 0.0002;
        if (m.x < -0.05) m.x += 1.1;
        if (m.x > 1.05) m.x -= 1.1;
        if (m.y < -0.05) m.y += 1.1;
        if (m.y > 1.05) m.y -= 1.1;

        const sx = m.x * viewW;
        const sy = m.y * viewH;

        if (boostStretch > 0.18 || speed > 260) {
          const len = (8 + boostStretch * 26) * m.depth;
          const ang = aircraft.angle;
          ctx.strokeStyle = 'rgba(255, 248, 224, ' + (m.alpha * (0.45 + boostStretch * 0.9)).toFixed(3) + ')';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - Math.cos(ang) * len, sy - Math.sin(ang) * len);
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(255, 244, 212, ' + (m.alpha * 0.72).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(sx, sy, m.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    /**
     * Warm golden-hour aerial vignette overlay.
     */
    drawVignette(ctx, viewW, viewH) {
      ctx.save();
      const maxR = Math.hypot(viewW, viewH) * 0.62;
      const g = ctx.createRadialGradient(
        viewW * 0.48, viewH * 0.46, maxR * 0.36,
        viewW * 0.5, viewH * 0.5, maxR
      );
      g.addColorStop(0, 'rgba(255, 224, 165, 0.03)');
      g.addColorStop(0.68, 'rgba(20, 32, 48, 0.06)');
      g.addColorStop(1, 'rgba(12, 22, 34, 0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();
    }
  }

  SB.Atmosphere = {
    Atmosphere
  };
})(window.Skybirds = window.Skybirds || {});
