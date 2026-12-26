(function (SB) {
  'use strict';

  /**
   * Manages the brass-and-parchment HUD:
   * - Circular minimap radar canvas (updates periodically to stay fast)
   * - Biome banner transition when entering a new region
   * - Boost pressure bar & touch boost button
   * - Hide HUD (Concept Art / Photo Mode)
   */
  class HUD {
    constructor(world, callbacks) {
      this.world = world;
      this.callbacks = callbacks || {};
      this.hidden = false;

      this.root = document.getElementById('hud-root');
      this.minimapCanvas = document.getElementById('minimap-canvas');
      this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;
      this.coordsEl = document.getElementById('hud-coords');
      this.seedEl = document.getElementById('hud-seed');
      this.speedEl = document.getElementById('hud-speed');

      this.bannerEl = document.getElementById('biome-banner');
      this.bannerName = document.getElementById('biome-name');
      this.bannerSub = document.getElementById('biome-sub');
      this.bannerTimer = 0;

      this.welcomeEl = document.getElementById('welcome-toast');
      this.boostFill = document.getElementById('boost-fill');
      this.boostBtn = document.getElementById('btn-boost');
      this.btnAudio = document.getElementById('btn-audio');
      this.btnSteer = document.getElementById('btn-steer');
      this.btnZoom = document.getElementById('btn-zoom');
      this.btnSeed = document.getElementById('btn-seed');
      this.btnHide = document.getElementById('btn-hide');
      this.btnShowFab = document.getElementById('btn-show-hud');

      this.currentBiomeId = null;
      this.mapTimer = 0;
      this.mapImg = null;
      this.mapSize = 96;
      this.mapSampleCanvas = document.createElement('canvas');
      this.mapSampleCanvas.width = 48;
      this.mapSampleCanvas.height = 48;
      this.mapSampleCtx = this.mapSampleCanvas.getContext('2d');

      this._bindButtons();
    }

    _bindButtons() {
      if (this.btnAudio) {
        this.btnAudio.addEventListener('click', () => {
          const on = this.callbacks.onToggleAudio ? this.callbacks.onToggleAudio() : false;
          this.setAudioLabel(on);
        });
      }
      if (this.btnSteer) {
        this.btnSteer.addEventListener('click', () => {
          const mode = this.callbacks.onToggleSteer ? this.callbacks.onToggleSteer() : 'keys';
          this.btnSteer.textContent = mode === 'mouse' ? 'Mouse' : 'Teclado/Toque';
          this.btnSteer.classList.toggle('active', mode === 'mouse');
        });
      }
      if (this.btnZoom) {
        this.btnZoom.addEventListener('click', () => {
          const z = this.callbacks.onCycleZoom ? this.callbacks.onCycleZoom() : 1;
          this.btnZoom.textContent = Math.round(z * 100) + '%';
        });
      }
      if (this.btnSeed) {
        this.btnSeed.addEventListener('click', () => {
          if (this.callbacks.onNewSeed) this.callbacks.onNewSeed();
        });
      }
      if (this.btnHide) {
        this.btnHide.addEventListener('click', () => this.toggleHidden());
      }
      if (this.btnShowFab) {
        this.btnShowFab.addEventListener('click', () => this.toggleHidden());
      }

      // Dedicated touch/mouse boost button
      if (this.boostBtn) {
        const down = (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.boostBtn.classList.add('pressed');
          if (this.callbacks.onBoostChange) this.callbacks.onBoostChange(true);
        };
        const up = (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.boostBtn.classList.remove('pressed');
          if (this.callbacks.onBoostChange) this.callbacks.onBoostChange(false);
        };
        this.boostBtn.addEventListener('pointerdown', down);
        this.boostBtn.addEventListener('pointerup', up);
        this.boostBtn.addEventListener('pointerleave', up);
        this.boostBtn.addEventListener('pointercancel', up);
      }
    }

    setAudioLabel(on) {
      if (!this.btnAudio) return;
      this.btnAudio.textContent = on ? 'Som: ON' : 'Som: OFF';
      this.btnAudio.classList.toggle('active', on);
    }

    setZoomLabel(z) {
      if (this.btnZoom) this.btnZoom.textContent = Math.round(z * 100) + '%';
    }

    setSeedLabel(seed) {
      if (this.seedEl) this.seedEl.textContent = 'SEED ' + seed;
    }

    dismissWelcome() {
      if (this.welcomeEl && !this.welcomeEl.classList.contains('hidden')) {
        this.welcomeEl.classList.add('hidden');
      }
    }

    toggleHidden() {
      this.hidden = !this.hidden;
      if (this.root) this.root.classList.toggle('hud-hidden', this.hidden);
      if (this.btnShowFab) this.btnShowFab.classList.toggle('visible', this.hidden);
    }

    showBiome(biome, isInitial) {
      if (!this.bannerEl || !biome) return;
      this.bannerName.textContent = biome.name;
      this.bannerName.style.color = biome.accent;
      this.bannerSub.textContent = biome.subtitle;
      this.bannerEl.classList.add('show');
      this.bannerTimer = isInitial ? 4.2 : 3.2;
    }

    update(dt, aircraft, biome) {
      // Biome transition detection
      if (biome && biome.id !== this.currentBiomeId) {
        const isFirst = this.currentBiomeId === null;
        this.currentBiomeId = biome.id;
        this.showBiome(biome, isFirst);
        if (!isFirst && this.callbacks.onBiomeChange) {
          this.callbacks.onBiomeChange(biome);
        }
      }

      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0 && this.bannerEl) {
          this.bannerEl.classList.remove('show');
        }
      }

      if (this.coordsEl) {
        const cx = Math.round(aircraft.x / 10);
        const cy = Math.round(-aircraft.y / 10);
        this.coordsEl.textContent = cx + 'E  ' + cy + 'N';
      }

      if (this.speedEl) {
        const knots = Math.round(aircraft.speed * 0.62);
        this.speedEl.textContent = knots + ' kt';
      }

      if (this.boostFill) {
        const pct = Math.round(aircraft.boostFuel * 100);
        this.boostFill.style.width = pct + '%';
        this.boostFill.classList.toggle('boosting', aircraft.boosting);
      }

      // Refresh minimap radar ~10x/second
      this.mapTimer += dt;
      if (this.mapTimer >= 0.1 && this.minimapCtx && !this.hidden) {
        this.mapTimer = 0;
        this._renderMinimap(aircraft);
      }
    }

    _renderMinimap(aircraft) {
      const mctx = this.minimapCtx;
      const w = this.minimapCanvas.width;
      const h = this.minimapCanvas.height;
      const n = 48;
      const span = 2600; // world units covered by radar diameter
      const step = span / n;
      const x0 = aircraft.x - span * 0.5;
      const y0 = aircraft.y - span * 0.5;

      const sctx = this.mapSampleCtx;
      const img = sctx.createImageData(n, n);
      const data = img.data;

      for (let gy = 0; gy < n; gy++) {
        const wy = y0 + (gy + 0.5) * step;
        for (let gx = 0; gx < n; gx++) {
          const wx = x0 + (gx + 0.5) * step;
          const s = this.world.sample(wx, wy);
          const rgb = this.world.gen.getColor(s);
          const idx = (gy * n + gx) * 4;
          data[idx] = rgb[0];
          data[idx + 1] = rgb[1];
          data[idx + 2] = rgb[2];
          data[idx + 3] = 255;
        }
      }
      sctx.putImageData(img, 0, 0);

      mctx.clearRect(0, 0, w, h);
      mctx.save();
      mctx.beginPath();
      mctx.arc(w * 0.5, h * 0.5, w * 0.5, 0, Math.PI * 2);
      mctx.clip();

      mctx.imageSmoothingEnabled = true;
      mctx.drawImage(this.mapSampleCanvas, 0, 0, w, h);

      // Subtle compass radar rings
      mctx.strokeStyle = 'rgba(244, 224, 174, 0.28)';
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.arc(w * 0.5, h * 0.5, w * 0.28, 0, Math.PI * 2);
      mctx.stroke();

      // Cardinal N tick
      mctx.fillStyle = '#fff1c9';
      mctx.font = 'bold 9px sans-serif';
      mctx.textAlign = 'center';
      mctx.fillText('N', w * 0.5, 11);

      // Player aircraft chevron at center
      mctx.translate(w * 0.5, h * 0.5);
      mctx.rotate(aircraft.angle);
      mctx.fillStyle = '#ff4d42';
      mctx.strokeStyle = '#fff3d1';
      mctx.lineWidth = 1.4;
      mctx.beginPath();
      mctx.moveTo(7, 0);
      mctx.lineTo(-5, -4.5);
      mctx.lineTo(-2.5, 0);
      mctx.lineTo(-5, 4.5);
      mctx.closePath();
      mctx.fill();
      mctx.stroke();

      mctx.restore();
    }
  }

  SB.HUD = {
    HUD
  };
})(window.Skybirds = window.Skybirds || {});
