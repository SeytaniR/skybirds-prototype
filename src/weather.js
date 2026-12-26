(function (SB) {
  'use strict';

  const { clamp, lerp } = SB.Noise;

  const TIMES_OF_DAY = [
    { id: 'manha',     label: 'Manhã',     tint: [255, 198, 138], alpha: 0.12 },
    { id: 'dia',       label: 'Dia',       tint: [255, 248, 224], alpha: 0.02 },
    { id: 'tarde',     label: 'Tarde',     tint: [255, 168, 86],  alpha: 0.14 },
    { id: 'noite',     label: 'Noite',     tint: [14, 24, 58],    alpha: 0.36 },
    { id: 'madrugada', label: 'Madrugada', tint: [22, 34, 56],    alpha: 0.28 }
  ];

  // Auto sequence so players naturally experience shifting daylight + dramatic radioactive storm!
  const AUTO_SEQUENCE = [
    { tod: 'tarde',     weather: 'clear',     dur: 9.0 },
    { tod: 'noite',     weather: 'rad_storm', dur: 18.0 },
    { tod: 'madrugada', weather: 'clear',     dur: 10.0 },
    { tod: 'manha',     weather: 'clear',     dur: 10.0 },
    { tod: 'dia',       weather: 'clear',     dur: 10.0 }
  ];

  /**
   * Modular Weather & Time-of-Day Engine.
   * Currently features:
   * - Smooth transitions across Manhã / Dia / Tarde / Noite / Madrugada
   * - "Tempestade Radioativa" with eerie acid-emerald darkening, toxic rain streaks,
   *   lightning flashes + thunder, Geiger ticks, and dodgeable radioactive PNG hazards!
   */
  class WeatherSystem {
    constructor(sprites, isTouch) {
      this.sprites = sprites;
      this.isTouch = !!isTouch;

      // Mode: 'auto' | 'rad_storm' | 'night' | 'day'
      this.mode = 'auto';
      this.seqIndex = 0;
      this.seqTimer = 0;

      // Current target vs smoothly interpolated visual state
      this.todId = 'tarde';
      this.weatherId = 'clear';
      this.stormIntensity = 0; // 0 (clear) -> 1 (full radioactive storm)

      this.tintR = 255;
      this.tintG = 168;
      this.tintB = 86;
      this.tintA = 0.12;

      // Lightning & thunder
      this.lightningAlpha = 0;
      this.lightningTimer = 3.2;
      this.boltPoints = null;

      // Geiger counter SFX timer
      this.geigerTimer = 0.4;

      // Batched slanted acid-rain pool (lightweight for mobile FPS!)
      this.rain = [];
      const rainCount = this.isTouch ? 44 : 74;
      for (let i = 0; i < rainCount; i++) {
        this.rain.push({
          x: Math.random(),
          y: Math.random(),
          len: 16 + Math.random() * 20,
          speed: 0.9 + Math.random() * 0.65,
          alpha: 0.18 + Math.random() * 0.34
        });
      }

      // Flying radioactive hazards (world space, player must dodge!)
      // Frame 0: rusty toxic barrel, Frame 1: uranium crystal rock, Frame 2: spiked aerial mine
      this.hazards = [];
      this.hazardSpawnTimer = 0.8;
      this.maxHazards = this.isTouch ? 6 : 9;
      this.time = 0;
    }

    setMode(mode) {
      this.mode = mode;
      if (mode === 'rad_storm') {
        this.todId = 'noite';
        this.weatherId = 'rad_storm';
      } else if (mode === 'night') {
        this.todId = 'noite';
        this.weatherId = 'clear';
      } else if (mode === 'day') {
        this.todId = 'dia';
        this.weatherId = 'clear';
      } else {
        // Auto restarts at current sequence entry
        const entry = AUTO_SEQUENCE[this.seqIndex];
        this.todId = entry.tod;
        this.weatherId = entry.weather;
      }
    }

    cycleMode() {
      const order = ['auto', 'rad_storm', 'night', 'day'];
      const next = order[(order.indexOf(this.mode) + 1) % order.length];
      this.setMode(next);
      return next;
    }

    getModeButtonLabel() {
      switch (this.mode) {
        case 'rad_storm': return 'Clima: Rad!';
        case 'night': return 'Clima: Noite';
        case 'day': return 'Clima: Dia';
        default: return 'Clima: Auto';
      }
    }

    getHudBadge() {
      const tod = TIMES_OF_DAY.find((t) => t.id === this.todId) || TIMES_OF_DAY[2];
      if (this.weatherId === 'rad_storm' || this.stormIntensity > 0.45) {
        return {
          text: tod.label.toUpperCase() + ' · TEMPESTADE RADIOATIVA',
          isRad: true
        };
      }
      return {
        text: tod.label.toUpperCase() + ' · CÉU LIMPO',
        isRad: false
      };
    }

    reset() {
      this.hazards.length = 0;
      this.lightningAlpha = 0;
      this.boltPoints = null;
      this.hazardSpawnTimer = 0.7;
    }

    update(dt, aircraft, camX, camY, viewW, viewH, zoom, combat, audio) {
      this.time += dt;

      // Auto time-of-day & weather progression
      if (this.mode === 'auto') {
        this.seqTimer += dt;
        const cur = AUTO_SEQUENCE[this.seqIndex];
        if (this.seqTimer >= cur.dur) {
          this.seqTimer = 0;
          this.seqIndex = (this.seqIndex + 1) % AUTO_SEQUENCE.length;
        }
        const active = AUTO_SEQUENCE[this.seqIndex];
        this.todId = active.tod;
        this.weatherId = active.weather;
      }

      // Smoothly blend storm intensity
      const targetStorm = this.weatherId === 'rad_storm' ? 1.0 : 0.0;
      this.stormIntensity = lerp(this.stormIntensity, targetStorm, Math.min(1, dt * 0.95));

      // Blend lighting tint toward active time-of-day + eerie radioactive olive-emerald storm overlay
      const tod = TIMES_OF_DAY.find((t) => t.id === this.todId) || TIMES_OF_DAY[2];
      let targetR = tod.tint[0];
      let targetG = tod.tint[1];
      let targetB = tod.tint[2];
      let targetA = tod.alpha;

      if (this.stormIntensity > 0.01) {
        const s = this.stormIntensity;
        targetR = lerp(targetR, 14, s);
        targetG = lerp(targetG, 44, s);
        targetB = lerp(targetB, 28, s);
        targetA = lerp(targetA, 0.44, s);
      }

      const blendRate = Math.min(1, dt * 1.4);
      this.tintR = lerp(this.tintR, targetR, blendRate);
      this.tintG = lerp(this.tintG, targetG, blendRate);
      this.tintB = lerp(this.tintB, targetB, blendRate);
      this.tintA = lerp(this.tintA, targetA, blendRate);

      // Update slanted acid rain positions when storm is visible
      if (this.stormIntensity > 0.04) {
        const windX = -0.38;
        const windY = 1.0;
        for (let i = 0; i < this.rain.length; i++) {
          const r = this.rain[i];
          r.x += windX * r.speed * dt * (0.65 + this.stormIntensity * 0.5);
          r.y += windY * r.speed * dt * (0.65 + this.stormIntensity * 0.5);
          if (r.y > 1.08) {
            r.y -= 1.16;
            r.x = Math.random() * 1.25;
          }
          if (r.x < -0.08) {
            r.x += 1.2;
          }
        }
      }

      // Eerie green-cyan lightning flashes & thunder rumble during radioactive storm
      if (this.lightningAlpha > 0) {
        this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 2.4);
        if (this.lightningAlpha <= 0.02) this.boltPoints = null;
      }
      if (this.stormIntensity > 0.55) {
        this.lightningTimer -= dt;
        if (this.lightningTimer <= 0) {
          this.lightningTimer = 3.6 + Math.random() * 4.5;
          this.lightningAlpha = 0.55 + Math.random() * 0.3;
          this._generateBolt(viewW, viewH);
          if (combat) combat.addShake(4.8, 0.28);
          if (audio) audio.playThunder();
        }

        // Subtle eerie Geiger counter ticks
        this.geigerTimer -= dt;
        if (this.geigerTimer <= 0) {
          this.geigerTimer = 0.14 + Math.random() * 0.65;
          if (audio) audio.playGeigerTick();
        }
      }

      // Spawn & update flying radioactive hazards across the screen
      const worldHalfW = viewW / (2 * zoom);
      const worldHalfH = viewH / (2 * zoom);

      if (this.stormIntensity > 0.45 && this.hazards.length < this.maxHazards) {
        this.hazardSpawnTimer -= dt;
        if (this.hazardSpawnTimer <= 0) {
          this.hazardSpawnTimer = this.isTouch ? (1.15 + Math.random() * 0.75) : (0.85 + Math.random() * 0.55);
          this._spawnHazard(camX, camY, worldHalfW, worldHalfH);
        }
      }

      for (let i = this.hazards.length - 1; i >= 0; i--) {
        const h = this.hazards[i];
        h.life += dt;
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.rot += h.rotSpeed * dt;

        // Occasional bubbling toxic smoke puff
        if (combat && Math.random() < 0.22) {
          combat.vfx.push({
            kind: 'spark',
            x: h.x + (Math.random() - 0.5) * h.size * 0.5,
            y: h.y + (Math.random() - 0.5) * h.size * 0.5,
            vx: -h.vx * 0.12 + (Math.random() - 0.5) * 18,
            vy: -h.vy * 0.12 + (Math.random() - 0.5) * 18,
            size: 2.2 + Math.random() * 2.4,
            color: '#88ff58',
            life: 0,
            maxLife: 0.34
          });
        }

        // Remove if drifted far past screen bounds or expired
        const distCam = Math.hypot(h.x - camX, h.y - camY);
        if (h.life > 12 || distCam > Math.hypot(worldHalfW, worldHalfH) + 320) {
          this.hazards.splice(i, 1);
          continue;
        }

        // Collision check against player aircraft (generous fair hitbox!)
        if (aircraft && aircraft.hp > 0) {
          const dx = aircraft.x - h.x;
          const dy = aircraft.y - h.y;
          const hitR = aircraft.hitboxRadius + h.radius;
          if (dx * dx + dy * dy <= hitR * hitR) {
            const hit = aircraft.takeDamage(h.damage, h.x, h.y, combat, audio, 'RADIAÇÃO! -' + h.damage);
            if (hit) {
              const nd = Math.hypot(dx, dy) || 1;
              aircraft.applyKnockback((dx / nd) * 280, (dy / nd) * 280);
              if (combat) {
                combat.spawnSparks(h.x, h.y, 16, '#84ff48', 70, 240);
                combat.vfx.push({
                  kind: 'ring',
                  x: h.x,
                  y: h.y,
                  r0: 10,
                  r1: 68,
                  color: '#8cff4e',
                  life: 0,
                  maxLife: 0.38
                });
              }
              if (audio) audio.playRadImpact();
              this.hazards.splice(i, 1);
            }
          }
        }
      }
    }

    _spawnHazard(camX, camY, halfW, halfH) {
      // Enter primarily from the stormwind direction (right / top edge sweeping down-left)
      const sideRoll = Math.random();
      let sx, sy, targetX, targetY;
      const pad = 110;

      if (sideRoll < 0.55) {
        // Right edge sweeping left/slightly down
        sx = camX + halfW + pad;
        sy = camY + (Math.random() * 2 - 1) * halfH * 0.92;
        targetX = camX - halfW - 100;
        targetY = sy + (Math.random() * 2 - 1) * 180 + 70;
      } else if (sideRoll < 0.85) {
        // Top edge sweeping down-left
        sx = camX + (Math.random() * 2 - 0.65) * halfW;
        sy = camY - halfH - pad;
        targetX = sx - 160 + (Math.random() - 0.5) * 220;
        targetY = camY + halfH + 100;
      } else {
        // Left edge rare gust for unpredictability
        sx = camX - halfW - pad;
        sy = camY + (Math.random() * 2 - 1) * halfH * 0.85;
        targetX = camX + halfW + 100;
        targetY = sy + (Math.random() - 0.5) * 180;
      }

      const ang = Math.atan2(targetY - sy, targetX - sx);
      const frame = Math.floor(Math.random() * 3); // 0=barrel, 1=crystal, 2=mine
      const size = frame === 2 ? 64 : frame === 1 ? 66 : 58;
      const speed = frame === 2 ? (150 + Math.random() * 55) : (210 + Math.random() * 85);

      this.hazards.push({
        frame,
        x: sx,
        y: sy,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        size,
        radius: size * 0.31, // Forgiving hitbox inside the visual outline
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (frame === 2 ? 0.9 : 1.8),
        damage: frame === 2 ? 22 : 16,
        life: 0
      });
    }

    _generateBolt(viewW, viewH) {
      const pts = [];
      let x = viewW * (0.18 + Math.random() * 0.64);
      let y = 0;
      pts.push([x, y]);
      const segs = 7;
      for (let i = 1; i <= segs; i++) {
        x += (Math.random() - 0.5) * 86;
        y = (i / segs) * viewH * 0.72;
        pts.push([x, y]);
      }
      this.boltPoints = pts;
    }

    /**
     * Draw flying radioactive hazards in WORLD space (called inside camera transform).
     */
    drawHazardsWorld(ctx) {
      if (this.hazards.length === 0) return;
      ctx.save();
      for (let i = 0; i < this.hazards.length; i++) {
        const h = this.hazards[i];
        const pulse = 0.24 + 0.12 * Math.sin(this.time * 7 + i * 1.9);

        // Soft eerie neon-green radiation halo around object
        ctx.fillStyle = 'rgba(116, 255, 68, ' + pulse.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.size * 0.60, 0, Math.PI * 2);
        ctx.fill();

        // Dark aerial drop shadow
        ctx.save();
        ctx.translate(h.x + 22, h.y + 26);
        ctx.rotate(h.rot);
        this.sprites.drawShadow(ctx, 'rad_hazards', h.frame, 3, h.size * 0.92, h.size * 0.92, 0.28);
        ctx.restore();

        // Illustrated PNG sprite
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.rotate(h.rot);
        if (!this.sprites.drawFrame(ctx, 'rad_hazards', h.frame, 3, h.size, h.size, 0)) {
          ctx.fillStyle = '#5ee846';
          ctx.beginPath();
          ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    /**
     * Draw screen-space atmosphere overlay:
     * time-of-day lighting tint, acid-green storm rain streaks, lightning flash & bolt,
     * pulsing radioactive vignette, and edge warning arrows for incoming hazards!
     */
    drawOverlayScreen(ctx, viewW, viewH, camX, camY, zoom) {
      // 1. Time-of-day & storm tint (single super-cheap fillRect!)
      if (this.tintA > 0.01) {
        ctx.fillStyle =
          'rgba(' + Math.round(this.tintR) + ',' + Math.round(this.tintG) + ',' + Math.round(this.tintB) + ',' + this.tintA.toFixed(3) + ')';
        ctx.fillRect(0, 0, viewW, viewH);
      }

      // 2. Acid-green slanted rain streaks (batched into 1 single stroke!)
      if (this.stormIntensity > 0.05) {
        ctx.save();
        ctx.strokeStyle = 'rgba(138, 255, 96, ' + (0.28 * this.stormIntensity).toFixed(3) + ')';
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < this.rain.length; i++) {
          const r = this.rain[i];
          const sx = r.x * viewW;
          const sy = r.y * viewH;
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - r.len * 0.42, sy + r.len);
        }
        ctx.stroke();

        // Pulsing eerie toxic border vignette during radioactive storm
        const pulse = 0.24 + 0.1 * Math.sin(this.time * 3.8);
        const maxR = Math.hypot(viewW, viewH) * 0.62;
        const vg = ctx.createRadialGradient(
          viewW * 0.5, viewH * 0.5, maxR * 0.34,
          viewW * 0.5, viewH * 0.5, maxR
        );
        vg.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vg.addColorStop(0.75, 'rgba(18, 46, 22, ' + (0.14 * this.stormIntensity).toFixed(3) + ')');
        vg.addColorStop(1, 'rgba(42, 168, 52, ' + (pulse * this.stormIntensity).toFixed(3) + ')');
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, viewW, viewH);
        ctx.restore();
      }

      // 3. Green-cyan lightning bolt + atmospheric flash
      if (this.lightningAlpha > 0.02) {
        ctx.save();
        ctx.fillStyle = 'rgba(178, 255, 198, ' + (this.lightningAlpha * 0.42).toFixed(3) + ')';
        ctx.fillRect(0, 0, viewW, viewH);

        if (this.boltPoints && this.boltPoints.length > 1) {
          ctx.strokeStyle = 'rgba(116, 255, 148, ' + this.lightningAlpha.toFixed(3) + ')';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(this.boltPoints[0][0], this.boltPoints[0][1]);
          for (let i = 1; i < this.boltPoints.length; i++) {
            ctx.lineTo(this.boltPoints[i][0], this.boltPoints[i][1]);
          }
          ctx.stroke();

          ctx.strokeStyle = 'rgba(240, 255, 245, ' + this.lightningAlpha.toFixed(3) + ')';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        ctx.restore();
      }

      // 4. Edge warning indicators for incoming off-screen radioactive hazards
      if (this.hazards.length > 0) {
        const margin = 24;
        ctx.save();
        for (let i = 0; i < this.hazards.length; i++) {
          const h = this.hazards[i];
          const sx = (h.x - camX) * zoom + viewW * 0.5;
          const sy = (h.y - camY) * zoom + viewH * 0.5;
          if (sx >= -10 && sx <= viewW + 10 && sy >= -10 && sy <= viewH + 10) continue;

          // Only warn when the hazard is actually approaching and close to entering
          if (sx < -220 || sx > viewW + 220 || sy < -220 || sy > viewH + 220) continue;
          const ex = clamp(sx, margin, viewW - margin);
          const ey = clamp(sy, margin, viewH - margin);
          const flash = 0.65 + 0.35 * Math.sin(this.time * 16 + i);

          ctx.globalAlpha = flash;
          ctx.fillStyle = '#182418';
          ctx.strokeStyle = '#8aff4e';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(ex, ey, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#b4ff62';
          ctx.font = '900 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('!', ex, ey + 0.5);
        }
        ctx.restore();
      }
    }
  }

  SB.Weather = {
    WeatherSystem,
    TIMES_OF_DAY
  };
})(window.Skybirds = window.Skybirds || {});
