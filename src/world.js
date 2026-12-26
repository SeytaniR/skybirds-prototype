(function (SB) {
  'use strict';

  const { BiomeGenerator, BIOMES } = SB.Biomes;
  const { clamp } = SB.Noise;

  const CHUNK_SIZE = 256;
  const TILE_STEP = 2; // 128x128 crisp painterly grid baked smoothly to 256x256
  const GRID_N = CHUNK_SIZE / TILE_STEP;
  const PROP_PAD = 28; // Allows tree canopies & shadows to cross chunk borders seamlessly
  const MAX_CACHE = 96;
  const BAKE_BUDGET_PER_FRAME = 2;

  class World {
    constructor(seed) {
      this.setSeed(seed);
      this.cache = new Map(); // key -> { cx, cy, canvas, propsCanvas, animated, lastUsed }
      this.frameCounter = 0;
      this.totalBaked = 0;
    }

    setSeed(seed) {
      this.seed = seed >>> 0;
      this.gen = new BiomeGenerator(this.seed);
      this.cache = new Map();
      this.totalBaked = 0;
    }

    key(cx, cy) {
      return cx + ',' + cy;
    }

    sample(wx, wy) {
      return this.gen.sample(wx, wy);
    }

    getBiomeAt(wx, wy) {
      const s = this.gen.sample(wx, wy);
      return BIOMES[s.biomeId] || BIOMES.ocean;
    }

    /**
     * Bake a single chunk onto:
     * 1. `canvas` (256x256): strictly seamless terrain from a 2px-padded low-res buffer
     * 2. `propsCanvas` (312x312): transparent padded overlay so trees/rocks/docks never clip
     */
    bakeChunk(cx, cy) {
      const canvas = document.createElement('canvas');
      canvas.width = CHUNK_SIZE;
      canvas.height = CHUNK_SIZE;
      const ctx = canvas.getContext('2d');

      const imgPad = 2;
      const lowN = GRID_N + imgPad * 2;
      const elevPad = imgPad + 1;
      const stride = GRID_N + elevPad * 2;
      const elevGrid = new Float32Array(stride * stride);
      const samples = new Array(lowN * lowN);

      const wx0 = cx * CHUNK_SIZE;
      const wy0 = cy * CHUNK_SIZE;

      for (let gy = -elevPad; gy < GRID_N + elevPad; gy++) {
        const wy = wy0 + (gy + 0.5) * TILE_STEP;
        for (let gx = -elevPad; gx < GRID_N + elevPad; gx++) {
          const wx = wx0 + (gx + 0.5) * TILE_STEP;
          const s = this.gen.sample(wx, wy);
          elevGrid[(gy + elevPad) * stride + (gx + elevPad)] = s.elevation;
          if (gx >= -imgPad && gx < GRID_N + imgPad && gy >= -imgPad && gy < GRID_N + imgPad) {
            samples[(gy + imgPad) * lowN + (gx + imgPad)] = s;
          }
        }
      }

      const low = document.createElement('canvas');
      low.width = lowN;
      low.height = lowN;
      const lctx = low.getContext('2d');
      const img = lctx.createImageData(lowN, lowN);
      const data = img.data;

      // NW sun direction (normalized)
      const sunX = -0.68;
      const sunY = -0.68;

      for (let gy = -imgPad; gy < GRID_N + imgPad; gy++) {
        const ly = gy + imgPad;
        const ey = gy + elevPad;
        const wy = wy0 + (gy + 0.5) * TILE_STEP;
        for (let gx = -imgPad; gx < GRID_N + imgPad; gx++) {
          const lx = gx + imgPad;
          const ex = gx + elevPad;
          const wx = wx0 + (gx + 0.5) * TILE_STEP;
          const s = samples[ly * lowN + lx];
          const rgb = this.gen.getColor(s);

          // Central-difference elevation gradient for crisp relief
          const eL = elevGrid[ey * stride + (ex - 1)];
          const eR = elevGrid[ey * stride + (ex + 1)];
          const eU = elevGrid[(ey - 1) * stride + ex];
          const eD = elevGrid[(ey + 1) * stride + ex];

          const dx = (eR - eL) * 44;
          const dy = (eD - eU) * 44;

          if (s.elevation > 0.474) {
            const dot = -(dx * sunX + dy * sunY);
            const shade = clamp(0.96 + dot * 0.42, 0.68, 1.22);
            const warm = clamp(dot * 16, -12, 16);
            rgb[0] = clamp(Math.round(rgb[0] * shade + warm * 0.9), 0, 255);
            rgb[1] = clamp(Math.round(rgb[1] * shade + warm * 0.4), 0, 255);
            rgb[2] = clamp(Math.round(rgb[2] * shade - warm * 0.5), 0, 255);

            // Subtle topographic terrace lines on highlands
            if (s.elevation > 0.58) {
              const terrace = (s.elevation * 15) % 1;
              if (terrace < 0.06) {
                rgb[0] = clamp(rgb[0] - 9, 0, 255);
                rgb[1] = clamp(rgb[1] - 8, 0, 255);
                rgb[2] = clamp(rgb[2] - 6, 0, 255);
              }
            }
          } else {
            // Subtle continuous ocean wave shimmer
            const wave = Math.sin(wx * 0.042 + wy * 0.028) * 3.0;
            rgb[0] = clamp(Math.round(rgb[0] + wave * 0.4), 0, 255);
            rgb[1] = clamp(Math.round(rgb[1] + wave * 0.8), 0, 255);
            rgb[2] = clamp(Math.round(rgb[2] + wave * 1.1), 0, 255);
          }

          const idx = (ly * lowN + lx) * 4;
          data[idx] = rgb[0];
          data[idx + 1] = rgb[1];
          data[idx + 2] = rgb[2];
          data[idx + 3] = 255;
        }
      }

      lctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      // Sample strictly interior [imgPad..GRID_N+imgPad] so filtering pulls real neighbor texels
      ctx.drawImage(low, imgPad, imgPad, GRID_N, GRID_N, 0, 0, CHUNK_SIZE, CHUNK_SIZE);

      // Bake static props onto a padded transparent canvas so trees never clip at chunk borders
      const propsCanvas = document.createElement('canvas');
      propsCanvas.width = CHUNK_SIZE + PROP_PAD * 2;
      propsCanvas.height = CHUNK_SIZE + PROP_PAD * 2;
      const pctx = propsCanvas.getContext('2d');
      pctx.translate(PROP_PAD, PROP_PAD);

      const props = this.gen.generateChunkProps(cx, cy, CHUNK_SIZE);
      for (let i = 0; i < props.statics.length; i++) {
        this.drawStaticProp(pctx, props.statics[i]);
      }

      this.totalBaked++;
      return {
        cx,
        cy,
        canvas,
        propsCanvas,
        animated: props.animated,
        lastUsed: this.frameCounter
      };
    }

    drawStaticProp(ctx, p) {
      ctx.save();
      ctx.translate(p.x, p.y);

      if (p.type === 'tree' || p.type === 'willow') {
        const r = p.r;
        // Soft SE drop shadow matching NW golden-hour sun
        ctx.fillStyle = 'rgba(18, 36, 24, 0.34)';
        ctx.beginPath();
        ctx.ellipse(r * 0.42, r * 0.46, r * 1.05, r * 0.9, 0.2, 0, Math.PI * 2);
        ctx.fill();

        const baseColors = p.type === 'willow'
          ? ['#396e5a', '#4f8f72', '#7cb892']
          : [
              ['#2d683e', '#488d48', '#83bd58'],
              ['#3a6e32', '#5c963c', '#a2c65a'],
              ['#2c5d42', '#3f8054', '#6fb069']
            ][p.variant || 0];

        // Dark outer canopy cluster
        ctx.fillStyle = baseColors[0];
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.arc(r * 0.45, -r * 0.25, r * 0.65, 0, Math.PI * 2);
        ctx.arc(-r * 0.4, r * 0.32, r * 0.6, 0, Math.PI * 2);
        ctx.fill();

        // Mid crown
        ctx.fillStyle = baseColors[1];
        ctx.beginPath();
        ctx.arc(-r * 0.14, -r * 0.16, r * 0.78, 0, Math.PI * 2);
        ctx.fill();

        // Warm sunlit NW highlight
        ctx.fillStyle = baseColors[2];
        ctx.beginPath();
        ctx.arc(-r * 0.34, -r * 0.36, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'pine') {
        const r = p.r;
        ctx.fillStyle = 'rgba(20, 26, 22, 0.36)';
        ctx.beginPath();
        ctx.ellipse(r * 0.45, r * 0.5, r * 0.9, r * 0.65, 0.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(p.rot);
        ctx.fillStyle = '#27523a';
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const rad = i % 2 === 0 ? r * 1.05 : r * 0.52;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#538a56';
        ctx.beginPath();
        ctx.arc(-r * 0.15, -r * 0.15, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'rock') {
        const r = p.r;
        ctx.fillStyle = 'rgba(28, 22, 18, 0.30)';
        ctx.beginPath();
        ctx.ellipse(r * 0.35, r * 0.42, r * 0.95, r * 0.72, 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(p.rot);
        ctx.fillStyle = '#736f6c';
        ctx.beginPath();
        ctx.moveTo(-r * 0.85, -r * 0.2);
        ctx.lineTo(-r * 0.2, -r * 0.85);
        ctx.lineTo(r * 0.72, -r * 0.45);
        ctx.lineTo(r * 0.85, r * 0.4);
        ctx.lineTo(r * 0.1, r * 0.78);
        ctx.lineTo(-r * 0.65, r * 0.55);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#b4ada4';
        ctx.beginPath();
        ctx.moveTo(-r * 0.65, -r * 0.18);
        ctx.lineTo(-r * 0.15, -r * 0.7);
        ctx.lineTo(r * 0.42, -r * 0.32);
        ctx.lineTo(-r * 0.05, r * 0.18);
        ctx.closePath();
        ctx.fill();
      } else if (p.type === 'ruin') {
        // Ancient brass/sandstone ring ruin
        ctx.rotate(p.rot);
        ctx.strokeStyle = 'rgba(92, 68, 42, 0.45)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, p.r * 1.4, 0.3, Math.PI * 1.65);
        ctx.stroke();
        ctx.strokeStyle = '#d4b27c';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, p.r * 1.4, 0.3, Math.PI * 1.65);
        ctx.stroke();
      } else if (p.type === 'dock') {
        // Dieselpunk wooden airship/sea pier with brass mooring ring
        ctx.rotate(p.rot);
        ctx.fillStyle = 'rgba(18, 22, 26, 0.32)';
        ctx.fillRect(-16, -4, 38, 12);

        ctx.fillStyle = '#8b5e3c';
        ctx.fillRect(-18, -6, 36, 12);
        ctx.strokeStyle = '#563720';
        ctx.lineWidth = 1;
        for (let x = -14; x <= 14; x += 4) {
          ctx.beginPath();
          ctx.moveTo(x, -6);
          ctx.lineTo(x, 6);
          ctx.stroke();
        }
        // Brass mooring pad
        ctx.fillStyle = '#c89d54';
        ctx.beginPath();
        ctx.arc(18, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#6c492c';
        ctx.beginPath();
        ctx.arc(18, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
        // Tiny crimson warehouse roof
        ctx.fillStyle = '#a23b32';
        ctx.fillRect(-18, -9, 13, 18);
        ctx.fillStyle = '#c45245';
        ctx.fillRect(-18, -9, 6, 18);
      }

      ctx.restore();
    }

    /**
     * Draw visible chunks and animated world landmarks.
     */
    render(ctx, camX, camY, viewW, viewH, zoom, time) {
      this.frameCounter++;
      const halfW = viewW / (2 * zoom);
      const halfH = viewH / (2 * zoom);

      const minCX = Math.floor((camX - halfW) / CHUNK_SIZE) - 1;
      const maxCX = Math.floor((camX + halfW) / CHUNK_SIZE) + 1;
      const minCY = Math.floor((camY - halfH) / CHUNK_SIZE) - 1;
      const maxCY = Math.floor((camY + halfH) / CHUNK_SIZE) + 1;

      const missing = [];
      const visibleChunks = [];

      for (let cy = minCY; cy <= maxCY; cy++) {
        for (let cx = minCX; cx <= maxCX; cx++) {
          const k = this.key(cx, cy);
          const entry = this.cache.get(k);
          if (entry) {
            entry.lastUsed = this.frameCounter;
            visibleChunks.push(entry);
          } else {
            const dist = Math.hypot((cx + 0.5) * CHUNK_SIZE - camX, (cy + 0.5) * CHUNK_SIZE - camY);
            missing.push({ cx, cy, dist, k });
          }
        }
      }

      // Bake closest missing chunks first, strictly budgeted for silky 60 FPS
      if (missing.length > 0) {
        missing.sort((a, b) => a.dist - b.dist);
        const budget = this.totalBaked < 10 ? 5 : BAKE_BUDGET_PER_FRAME;
        for (let i = 0; i < Math.min(budget, missing.length); i++) {
          const m = missing[i];
          const baked = this.bakeChunk(m.cx, m.cy);
          this.cache.set(m.k, baked);
          visibleChunks.push(baked);
        }
      }

      // LRU eviction
      if (this.cache.size > MAX_CACHE) {
        const entries = Array.from(this.cache.entries());
        entries.sort((a, b) => a[1].lastUsed - b[1].lastUsed);
        const removeCount = this.cache.size - MAX_CACHE;
        for (let i = 0; i < removeCount; i++) {
          this.cache.delete(entries[i][0]);
        }
      }

      // Fill deep ocean fallback behind unbaked outer edge
      ctx.fillStyle = '#0e365c';
      ctx.fillRect(camX - halfW - 10, camY - halfH - 10, halfW * 2 + 20, halfH * 2 + 20);

      // Pass 1: Strictly seamless terrain canvases
      for (let i = 0; i < visibleChunks.length; i++) {
        const c = visibleChunks[i];
        ctx.drawImage(c.canvas, c.cx * CHUNK_SIZE - 0.25, c.cy * CHUNK_SIZE - 0.25, CHUNK_SIZE + 0.5, CHUNK_SIZE + 0.5);
      }

      // Subtle sunlit ocean sparkle glints
      this.drawOceanGlints(ctx, camX, camY, halfW, halfH, time);

      // Pass 2: Unclipped static props (trees, shadows, rocks, ruins, docks)
      for (let i = 0; i < visibleChunks.length; i++) {
        const c = visibleChunks[i];
        ctx.drawImage(c.propsCanvas, c.cx * CHUNK_SIZE - PROP_PAD, c.cy * CHUNK_SIZE - PROP_PAD);
      }

      // Pass 3: Live animated props & landmarks on top of terrain
      for (let i = 0; i < visibleChunks.length; i++) {
        const list = visibleChunks[i].animated;
        for (let j = 0; j < list.length; j++) {
          this.drawAnimatedProp(ctx, list[j], time);
        }
      }
    }

    drawOceanGlints(ctx, camX, camY, halfW, halfH, time) {
      const cell = 140;
      const x0 = Math.floor((camX - halfW) / cell);
      const x1 = Math.floor((camX + halfW) / cell);
      const y0 = Math.floor((camY - halfH) / cell);
      const y1 = Math.floor((camY + halfH) / cell);

      ctx.strokeStyle = 'rgba(255, 250, 224, 0.24)';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const h = Math.sin(x * 12.9898 + y * 78.233 + this.seed * 0.01) * 43758.5453;
          const f = h - Math.floor(h);
          if (f > 0.65) continue;
          const wx = (x + 0.2 + f * 0.7) * cell + Math.sin(time * 0.7 + f * 10) * 8;
          const wy = (y + 0.3 + ((f * 7) % 1) * 0.5) * cell;
          const s = this.gen.sample(wx, wy);
          if (s.elevation < 0.455) {
            const pulse = Math.max(0, Math.sin(time * 2.1 + f * 31.4));
            if (pulse > 0.2) {
              const len = 5 + pulse * 9;
              ctx.globalAlpha = pulse * 0.55;
              ctx.beginPath();
              ctx.moveTo(wx - len * 0.5, wy);
              ctx.lineTo(wx + len * 0.5, wy);
              ctx.stroke();
            }
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    drawAnimatedProp(ctx, p, time) {
      ctx.save();
      ctx.translate(p.wx, p.wy);

      if (p.type === 'windmill') {
        const ang = time * p.speed + p.phase;
        // Shadow
        ctx.fillStyle = 'rgba(26, 18, 12, 0.32)';
        ctx.beginPath();
        ctx.ellipse(7, 8, 11, 10, 0.2, 0, Math.PI * 2);
        ctx.fill();

        // Tower roof
        ctx.fillStyle = '#a44834';
        ctx.beginPath();
        ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d99e4e';
        ctx.beginPath();
        ctx.arc(-1.5, -1.5, 6, 0, Math.PI * 2);
        ctx.fill();

        // Rotating brass & cream canvas sails
        ctx.rotate(ang);
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI * 0.5);
          ctx.fillStyle = '#5f4329';
          ctx.fillRect(2, -1.1, 20, 2.2);
          ctx.fillStyle = '#f4e6c6';
          ctx.strokeStyle = '#9c7848';
          ctx.lineWidth = 0.8;
          ctx.fillRect(7, 0.8, 14, 5.2);
          ctx.strokeRect(7, 0.8, 14, 5.2);
        }
        ctx.fillStyle = '#e5b963';
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'lighthouse') {
        const ang = time * p.speed + p.phase;
        // Sweeping golden light cone
        ctx.save();
        ctx.rotate(ang);
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 88);
        grad.addColorStop(0, 'rgba(255, 240, 175, 0.45)');
        grad.addColorStop(1, 'rgba(255, 240, 175, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 88, -0.26, 0.26);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Tower shadow & base
        ctx.fillStyle = 'rgba(20, 24, 30, 0.35)';
        ctx.beginPath();
        ctx.ellipse(5, 6, 9, 8.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f0ebe0';
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b93f33';
        ctx.beginPath();
        ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff5c2';
        ctx.beginPath();
        ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'steam') {
        // Rising translucent thermal steam rings
        for (let i = 0; i < 3; i++) {
          const t = ((time * 0.45 + p.phase + i / 3) % 1);
          const r = 4 + t * 22;
          ctx.fillStyle = 'rgba(232, 246, 242, ' + ((1 - t) * 0.28).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(t * 14, -t * 10, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(54, 92, 82, 0.65)';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'foam') {
        const t = (time * 0.52 + p.phase) % (Math.PI * 2);
        const pulse = Math.sin(t) * 0.5 + 0.5;
        const outerR = p.r + pulse * 6;
        const grad = ctx.createRadialGradient(0, 0, Math.max(1, outerR * 0.55), 0, 0, outerR);
        grad.addColorStop(0, 'rgba(244, 252, 250, 0)');
        grad.addColorStop(0.75, 'rgba(244, 252, 250, ' + (0.06 + pulse * 0.11).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(244, 252, 250, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, 0, outerR * 1.15, outerR * 0.85, p.phase * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'boat') {
        // Peaceful bobbing & circular drift sailboat with white wake
        const loop = time * 0.22 + p.phase;
        const bx = Math.cos(loop) * 26;
        const by = Math.sin(loop) * 16;
        const heading = Math.atan2(Math.cos(loop) * 16, -Math.sin(loop) * 26);
        ctx.translate(bx, by);
        ctx.rotate(heading);

        // V-shaped wake
        ctx.strokeStyle = 'rgba(235, 248, 252, 0.36)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(-22, -7);
        ctx.moveTo(-6, 0);
        ctx.lineTo(-22, 7);
        ctx.stroke();

        // Hull
        ctx.fillStyle = '#7e4e32';
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.5, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Cream sail catching golden sun
        ctx.fillStyle = '#f8f0dc';
        ctx.beginPath();
        ctx.ellipse(1, -2.2, 4.2, 1.8, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  SB.World = {
    CHUNK_SIZE,
    World
  };
})(window.Skybirds = window.Skybirds || {});
