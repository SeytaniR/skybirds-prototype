(function (SB) {
  'use strict';

  const { clamp, lerp } = SB.Noise;

  function angleDiff(from, to) {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  class Aircraft {
    constructor(x, y, sprites, buildConfig) {
      this.x = x || 0;
      this.y = y || 0;
      this.sprites = sprites;
      this.angle = -Math.PI * 0.25;
      this.speed = 195;
      this.cruiseSpeed = 205;
      this.boostSpeed = 400;
      this.minSpeed = 105;
      this.turnRate = 3.55;
      this.boostDrain = 0.34;
      this.boostRegen = 0.28;
      this.fireRateMult = 1.0;
      this.poisonResist = 0.0;
      this.kbResist = 0.0;

      this.drawSize = 104;
      this.hitboxRadius = 11; // Fair Steambirds-style tight core hitbox!

      this.maxHp = 100;
      this.hp = this.maxHp;
      this.invulnTimer = 0;
      this.flashAlpha = 0;
      this.kbVx = 0;
      this.kbVy = 0;
      this.hooked = false;

      // Corrosive acid poison DoT (applied by Centopeia Ácida)
      this.poisonTimer = 0;
      this.poisonTickTimer = 0;
      this.poisonDps = 4;
      this.poisonBubbleTimer = 0;

      this.bank = 0; // -1 (left) to +1 (right)
      this.altitude = 1.0;
      this.boostFuel = 1.0;
      this.boosting = false;
      this.boostHeat = 0;

      // Modular weapons & state
      this.fireCooldown = 0;
      this.fireInterval = 0.14;
      this.sideCooldown = 0.6;
      this.flamerCooldown = 0;
      this.rearCooldown = 0;
      this.mineCooldown = 0.8;
      this.flameTimer = 0;
      this.turretAngle = this.angle + Math.PI;
      this.turretLocalAngle = Math.PI;
      this.autoFire = true;

      this.dmgMult = 1.0;
      this.projSpeedMult = 1.0;
      this.maxShield = 0;
      this.shield = 0;
      this.shieldRegenDelay = 0;
      this.shockOnHit = false;
      this._pendingShock = false;

      // Pre-baked modular aircraft cache
      this.buildConfig = null;
      this.stats = null;
      this.baked = null;
      this._lastSpriteCount = -1;
      this._modFlashCanvas = document.createElement('canvas');
      this._modFlashCanvas.width = 192;
      this._modFlashCanvas.height = 192;
      this._modFlashCtx = this._modFlashCanvas.getContext('2d');

      // Wingtip contrails
      this.trailL = [];
      this.trailR = [];
      this.maxTrail = 20;

      // Exhaust steam / afterburner particles
      this.particles = [];

      // Fluttering red aviator scarf
      this.scarf = [];
      for (let i = 0; i < 7; i++) {
        this.scarf.push({ x: this.x - i * 4, y: this.y });
      }
      this.time = 0;
      this.spawnTimer = 0;

      if (SB.Modular) {
        this.applyBuild(buildConfig || SB.Modular.loadSavedConfig(), true);
      }
    }

    applyBuild(rawCfg, refillHp = true) {
      if (!SB.Modular) return;
      const stats = SB.Modular.computeStats(rawCfg);
      const prevRatio = this.maxHp > 0 ? this.hp / this.maxHp : 1;
      this.buildConfig = stats.cfg;
      this.stats = stats;

      this.maxHp = stats.maxHp;
      this.hp = refillHp ? this.maxHp : clamp(Math.round(prevRatio * this.maxHp), 1, this.maxHp);
      this.maxShield = stats.maxShield || 0;
      this.shield = refillHp ? this.maxShield : Math.min(this.shield, this.maxShield);
      this.shieldRegenDelay = 0;
      this.hitboxRadius = stats.hitboxRadius || 10.5;
      this.dmgMult = stats.dmgMult || 1.0;
      this.projSpeedMult = stats.projSpeedMult || 1.0;
      this.shockOnHit = !!stats.shockOnHit;

      this.cruiseSpeed = stats.cruiseSpeed;
      this.boostSpeed = stats.boostSpeed;
      this.minSpeed = stats.minSpeed;
      this.turnRate = stats.turnRate;
      this.boostDrain = stats.boostDrain;
      this.boostRegen = stats.boostRegen;
      this.fireRateMult = stats.fireRateMult;
      this.poisonResist = stats.poisonResist;
      this.kbResist = stats.kbResist;

      const baseFireInt = stats.cfg.front === 'cannon' ? 0.42
        : stats.cfg.front === 'gatling' ? 0.075
          : stats.cfg.front === 'tesla' ? 0.36
            : 0.14;
      this.fireInterval = baseFireInt / this.fireRateMult;
      this.fireCooldown = Math.min(this.fireCooldown, this.fireInterval);
      this.sideCooldown = 0.25;
      this.flamerCooldown = 0;
      this.rearCooldown = 0.15;
      this.mineCooldown = 0.65;

      this.baked = SB.Modular.bakeAircraft(this.buildConfig, this.sprites);
      this._lastSpriteCount = this.sprites ? this.sprites.loadedCount : 0;
    }

    _ensureBakedFresh() {
      if (!SB.Modular || !this.buildConfig || !this.sprites) return;
      if (!this.baked || this.sprites.loadedCount !== this._lastSpriteCount) {
        this.baked = SB.Modular.bakeAircraft(this.buildConfig, this.sprites);
        this._lastSpriteCount = this.sprites.loadedCount;
      }
    }

    _hasModularHull() {
      if (!this.buildConfig || !this.sprites) return false;
      return this.sprites.isReady('mod_hull_' + this.buildConfig.hull);
    }

    reset(x = 0, y = 0) {
      this.x = x;
      this.y = y;
      this.angle = -Math.PI * 0.25;
      this.bank = 0;
      this.hp = this.maxHp;
      this.shield = this.maxShield;
      this.shieldRegenDelay = 0;
      this._pendingShock = false;
      this.invulnTimer = 0;
      this.flashAlpha = 0;
      this.kbVx = 0;
      this.kbVy = 0;
      this.hooked = false;
      this.poisonTimer = 0;
      this.poisonTickTimer = 0;
      this.poisonBubbleTimer = 0;
      this.boostFuel = 1.0;
      this.boosting = false;
      this.boostHeat = 0;
      this.fireCooldown = 0;
      this.sideCooldown = 0.3;
      this.flamerCooldown = 0;
      this.rearCooldown = 0.15;
      this.mineCooldown = 0.7;
      this.flameTimer = 0;
      this.turretAngle = this.angle + Math.PI;
      this.turretLocalAngle = Math.PI;
      this.trailL.length = 0;
      this.trailR.length = 0;
      this.particles.length = 0;
      for (let i = 0; i < this.scarf.length; i++) {
        this.scarf[i].x = x - i * 4;
        this.scarf[i].y = y;
      }
    }

    applyPoison(duration = 5.0, dps = 4) {
      const resist = 1 - (this.poisonResist || 0);
      this.poisonTimer = Math.max(this.poisonTimer, duration);
      this.poisonDps = Math.max(1, Math.round(dps * resist));
      if (this.poisonTickTimer <= 0) this.poisonTickTimer = 0.9;
    }

    applyKnockback(vx, vy) {
      const mult = 1 - (this.kbResist || 0);
      this.kbVx += vx * mult;
      this.kbVy += vy * mult;
    }

    takeDamage(amount, srcX, srcY, combat, audio, label) {
      if (this.invulnTimer > 0 || this.hp <= 0) return false;
      let finalAmt = amount;
      if (label === 'RADIAÇÃO!' && this.poisonResist > 0) {
        finalAmt = Math.max(1, Math.round(amount * (1 - this.poisonResist * 0.5)));
      }
      this.shieldRegenDelay = 4.5;
      if (this.shockOnHit) this._pendingShock = true;

      if (this.shield > 0) {
        const absorbed = Math.min(this.shield, finalAmt);
        this.shield = Math.max(0, this.shield - absorbed);
        finalAmt -= absorbed;
        if (combat) {
          combat.spawnSparks(this.x, this.y, 9, '#76f2ff', 80, 220);
          combat.spawnFloatText(this.x, this.y - 26, 'ESCUDO!', '#8af4ff', 1.0);
        }
        if (audio && audio.playShieldHit) audio.playShieldHit();
      }

      if (finalAmt > 0) {
        this.hp = Math.max(0, this.hp - finalAmt);
        if (combat) {
          combat.spawnSparks(this.x, this.y, 10, '#ff8e4a', 70, 210);
          combat.spawnFloatText(this.x, this.y - 24, label || ('-' + finalAmt), '#ff7866', 1.05);
          combat.addShake(7.5, 0.25);
        }
        if (audio) audio.playPlayerHit();
      } else if (combat) {
        combat.addShake(3.2, 0.14);
      }

      this.invulnTimer = 0.65;
      this.flashAlpha = 0.85;
      if (this.hp <= 0 && combat) {
        combat.spawnExplosion(this.x, this.y, 1.25);
        if (audio) audio.playExplosion(1.1);
      }
      return true;
    }

    update(dt, input, targets, combat, audio) {
      this._ensureBakedFresh();
      this.time += dt;
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 5.0);

      // Corrosive acid poison damage-over-time
      if (this.poisonTimer > 0 && this.hp > 0) {
        this.poisonTimer = Math.max(0, this.poisonTimer - dt);
        this.poisonTickTimer -= dt;
        this.poisonBubbleTimer -= dt;

        if (this.poisonBubbleTimer <= 0 && combat && combat.vfx.length < 180) {
          this.poisonBubbleTimer = 0.08;
          combat.vfx.push({
            kind: 'spark',
            x: this.x + (Math.random() - 0.5) * 34,
            y: this.y + (Math.random() - 0.5) * 34,
            vx: -Math.cos(this.angle) * 30 + (Math.random() - 0.5) * 28,
            vy: -Math.sin(this.angle) * 30 + (Math.random() - 0.5) * 28,
            size: 2.6 + Math.random() * 2.4,
            color: Math.random() < 0.5 ? '#8eff4e' : '#ccff66',
            life: 0,
            maxLife: 0.36
          });
        }

        if (this.poisonTickTimer <= 0) {
          this.poisonTickTimer = 1.0;
          this.hp = Math.max(0, this.hp - this.poisonDps);
          if (combat) {
            combat.spawnFloatText(this.x, this.y - 28, '-' + this.poisonDps + ' ÁCIDO', '#9eff58', 0.96);
          }
          if (audio) audio.playAcidSizzle();
          if (this.hp <= 0 && combat) {
            combat.spawnExplosion(this.x, this.y, 1.2);
            if (audio) audio.playExplosion(1.0);
          }
        }
      }

      // Decay knockback velocity smoothly
      this.kbVx *= Math.pow(0.02, dt);
      this.kbVy *= Math.pow(0.02, dt);

      // If hooked by Crab Boss, plane is dragged by boss while still letting player aim/shoot!
      if (!this.hooked) {
        let turnRate = 0;
        const baseTurn = this.turnRate || 3.6;
        const maxTurn = this.boosting ? baseTurn * 0.84 : baseTurn;

        if (input.hasTargetDir) {
          const targetAngle = Math.atan2(input.dirY, input.dirX);
          const diff = angleDiff(this.angle, targetAngle);
          turnRate = clamp(diff * 6.5, -maxTurn, maxTurn);
        } else if (input.turnAxis) {
          turnRate = clamp(input.turnAxis, -1, 1) * maxTurn;
        }

        this.angle += turnRate * dt;

        const targetBank = clamp(turnRate / maxTurn, -1, 1);
        this.bank = lerp(this.bank, targetBank, Math.min(1, dt * 10));

        const wantBoost = input.boost && (this.boostFuel > 0.05 || (this.boosting && this.boostFuel > 0));
        if (wantBoost) {
          this.boosting = true;
          this.boostFuel = Math.max(0, this.boostFuel - dt * (this.boostDrain || 0.34));
        } else {
          this.boosting = false;
          this.boostFuel = Math.min(1, this.boostFuel + dt * (this.boostRegen || 0.28));
        }
        this.boostHeat = lerp(this.boostHeat, this.boosting ? 1 : 0, Math.min(1, dt * 10));

        const throttle = input.hasTargetDir ? clamp(0.68 + input.magnitude * 0.42, 0.62, 1.08) : 1.0;
        const targetSpeed = this.boosting
          ? this.boostSpeed
          : Math.max(this.minSpeed, this.cruiseSpeed * throttle);
        this.speed = lerp(this.speed, targetSpeed, Math.min(1, dt * 5.8));

        this.x += (Math.cos(this.angle) * this.speed + this.kbVx) * dt;
        this.y += (Math.sin(this.angle) * this.speed + this.kbVy) * dt;
      } else {
        this.boosting = false;
        this.boostHeat = 0;
        this.bank = Math.sin(this.time * 36) * 0.6;
      }

      // Normalize active target list for modular weapons (bosses + kamikaze drones)
      const list = Array.isArray(targets) ? targets : (targets ? [targets] : []);
      let nearestPt = null;
      let nearestDist = Infinity;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (!b || !b.active || b.defeated) continue;
        if (b.hp !== undefined && b.hp <= 0) continue;
        const pt = b.getClosestPoint ? b.getClosestPoint(this.x, this.y) : { x: b.x, y: b.y };
        if (!pt) continue;
        const d = Math.hypot(pt.x - this.x, pt.y - this.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearestPt = pt;
        }
      }

      const cfg = this.buildConfig || { hull: 'crimson', cabin: 'ace', lift: 'biplane', prop: 'propeller', front: 'mg', side: 'none', rear: 'none' };
      const cosA = Math.cos(this.angle);
      const sinA = Math.sin(this.angle);
      const perpX = -sinA;
      const perpY = cosA;
      const sScale = (this.drawSize * this.altitude) / 192;
      const sockets = (this.baked && this.baked.sockets) || { propY: -52, rotorY: -4, rotorX: 64.3, turretY: 24, rocketY: 56, rocketX: 20, sideX: 38, sideY: -6, cabY: -11 };

      const dmgMult = this.dmgMult || 1.0;
      const spdMult = this.projSpeedMult || 1.0;

      // Shield recharge timer (after 4.5s without taking damage)
      if (this.maxShield > 0 && this.hp > 0) {
        if (this.shieldRegenDelay > 0) {
          this.shieldRegenDelay = Math.max(0, this.shieldRegenDelay - dt);
        } else if (this.shield < this.maxShield) {
          this.shield = Math.min(this.maxShield, this.shield + dt * 10);
        }
      }

      // Tesla cabin counter-shockwave when hit!
      if (this._pendingShock && combat && this.hp > 0) {
        this._pendingShock = false;
        combat.vfx.push({ kind: 'ring', x: this.x, y: this.y, r0: 14, r1: 155, color: '#78f2ff', life: 0, maxLife: 0.36 });
        if (audio && audio.playTeslaZap) audio.playTeslaZap();
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (!b || !b.active || b.defeated) continue;
          if (b.drones && b.drones.length > 0) {
            for (let k = b.drones.length - 1; k >= 0; k--) {
              const dr = b.drones[k];
              if (dr && dr.hp > 0 && Math.hypot(dr.x - this.x, dr.y - this.y) <= 155) {
                combat.spawnLightningArc(this.x, this.y, dr.x, dr.y, '#80f4ff');
                dr.hp -= 25;
                dr.flash = 0.85;
                if (dr.hp <= 0) b.detonateDrone(k, this, list, combat, audio, 'CHOQUE!');
              }
            }
          } else {
            const pt = b.getClosestPoint ? b.getClosestPoint(this.x, this.y) : { x: b.x, y: b.y };
            if (pt && Math.hypot(pt.x - this.x, pt.y - this.y) <= 155) {
              combat.spawnLightningArc(this.x, this.y, pt.x, pt.y, '#80f4ff');
              if (b.checkBulletHit) b.checkBulletHit(pt.x, pt.y, 18, 25, combat, audio);
              else if (b.takeDamage) b.takeDamage(25, this.x, this.y, combat, audio);
            }
          }
        }
      }

      // Front & Wing-Gun Primary Firing
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      const shouldFire = this.hp > 0 && combat && nearestPt && (this.autoFire || input.fire);
      if (shouldFire && this.fireCooldown <= 0) {
        if (!this.autoFire || nearestDist < 760) {
          this._firePrimary(nearestPt, combat, audio, cfg, cosA, sinA, perpX, perpY, sockets, sScale);
          this.fireCooldown = this.fireInterval;
        }
      }

      // Side Homing Micro-Missiles
      this.sideCooldown = Math.max(0, this.sideCooldown - dt);
      if (this.hp > 0 && combat && cfg.side === 'missiles' && nearestPt && nearestDist < 780 && this.sideCooldown <= 0) {
        for (const side of [-1, 1]) {
          const mx = this.x - cosA * sockets.sideY * sScale + perpX * (side * sockets.sideX * sScale);
          const my = this.y - sinA * sockets.sideY * sScale + perpY * (side * sockets.sideX * sScale);
          combat.spawnPlayerBullet(mx, my, this.angle + side * 0.28, 440 * spdMult, Math.round(34 * dmgMult), {
            kind: 'missile',
            r: 6,
            maxLife: 2.4,
            turnRate: 4.5
          });
        }
        if (audio && audio.playMissileLaunch) audio.playMissileLaunch();
        this.sideCooldown = 1.65 / (this.fireRateMult || 1);
      }

      // Side Short-Range Continuous Flamethrowers
      this.flamerCooldown = Math.max(0, this.flamerCooldown - dt);
      if (this.hp > 0 && combat && cfg.side === 'flamer' && this.flamerCooldown <= 0 && (input.fire || (this.autoFire && nearestPt && nearestDist < 360))) {
        for (const side of [-1, 1]) {
          const fx = this.x - cosA * sockets.sideY * sScale + perpX * (side * sockets.sideX * sScale);
          const fy = this.y - sinA * sockets.sideY * sScale + perpY * (side * sockets.sideX * sScale);
          combat.spawnPlayerBullet(fx, fy, this.angle + (Math.random() - 0.5) * 0.22, 340, Math.round(10 * dmgMult), {
            kind: 'flamer',
            r: 9,
            maxLife: 0.48
          });
        }
        if (audio && audio.playFlamerPuff) audio.playFlamerPuff();
        this.flamerCooldown = 0.085 / (this.fireRateMult || 1);
      }

      // Rear Auto-360° Defense Turret
      this.rearCooldown = Math.max(0, this.rearCooldown - dt);
      if (cfg.rear === 'turret') {
        if (nearestPt && nearestDist < 680) {
          const desired = Math.atan2(nearestPt.y - this.y, nearestPt.x - this.x);
          const d = angleDiff(this.turretAngle, desired);
          this.turretAngle += clamp(d * 10, -8 * dt, 8 * dt);
          if (this.hp > 0 && combat && this.rearCooldown <= 0 && Math.abs(d) < 0.45) {
            const tx = this.x - cosA * sockets.turretY * sScale;
            const ty = this.y - sinA * sockets.turretY * sScale;
            const mx = tx + Math.cos(this.turretAngle) * 14;
            const my = ty + Math.sin(this.turretAngle) * 14;
            combat.spawnPlayerBullet(mx, my, this.turretAngle, 720 * spdMult, Math.round(11 * dmgMult), { kind: 'tracer', r: 4 });
            if (audio && audio.playTurretPop) audio.playTurretPop();
            this.rearCooldown = 0.28;
          }
        } else {
          const rest = this.angle + Math.PI;
          const d = angleDiff(this.turretAngle, rest);
          this.turretAngle += clamp(d * 3, -3 * dt, 3 * dt);
        }
        this.turretLocalAngle = this.turretAngle - this.angle;
      }

      // Rear Aerial Proximity Mines
      this.mineCooldown = Math.max(0, this.mineCooldown - dt);
      if (this.hp > 0 && combat && cfg.rear === 'mines' && nearestPt && this.mineCooldown <= 0) {
        const tx = this.x - cosA * 32;
        const ty = this.y - sinA * 32;
        combat.spawnPlayerBullet(tx, ty, this.angle + Math.PI, 85, Math.round(75 * dmgMult), {
          kind: 'mine',
          r: 10,
          maxLife: 9.0,
          aoeRadius: 126
        });
        if (audio && audio.playMineDrop) audio.playMineDrop();
        this.mineCooldown = 2.2;
      }

      // Twin Rocket Boosters scorch flame trail OR Pulse-Arc electric trail!
      this.flameTimer = Math.max(0, this.flameTimer - dt);
      if (this.hp > 0 && combat && this.boosting && this.flameTimer <= 0) {
        if (cfg.prop === 'rockets') {
          for (const side of [-1, 1]) {
            const rx = this.x - cosA * sockets.rocketY * sScale + perpX * (side * sockets.rocketX * sScale);
            const ry = this.y - sinA * sockets.rocketY * sScale + perpY * (side * sockets.rocketX * sScale);
            combat.spawnPlayerBullet(rx, ry, this.angle + Math.PI + (Math.random() - 0.5) * 0.25, 110, Math.round(8 * dmgMult), {
              kind: 'flame',
              r: 11,
              maxLife: 0.34
            });
          }
          this.flameTimer = 0.06;
        } else if (cfg.prop === 'pulse') {
          for (const side of [-1, 1]) {
            const px = this.x - cosA * (sockets.pulseY || 54) * sScale + perpX * (side * (sockets.pulseX || 22.7) * sScale);
            const py = this.y - sinA * (sockets.pulseY || 54) * sScale + perpY * (side * (sockets.pulseX || 22.7) * sScale);
            combat.spawnPlayerBullet(px, py, this.angle + Math.PI + (Math.random() - 0.5) * 0.2, 95, Math.round(10 * dmgMult), {
              kind: 'arc_pulse',
              r: 12,
              maxLife: 0.36
            });
          }
          this.flameTimer = 0.07;
        }
      }

      // Gentle altitude float
      this.altitude = 1.0 + Math.sin(this.time * 2.2) * 0.03 + this.boostHeat * 0.05;

      const tipSpan = (cfg.lift === 'rotors' ? 36 : 34) * (1 - Math.abs(this.bank) * 0.14);

      this.trailL.unshift({
        x: this.x - perpX * tipSpan - cosA * 4,
        y: this.y - perpY * tipSpan - sinA * 4,
        a: Math.abs(this.bank) * 0.55 + this.boostHeat * 0.48 + 0.12
      });
      this.trailR.unshift({
        x: this.x + perpX * tipSpan - cosA * 4,
        y: this.y + perpY * tipSpan - sinA * 4,
        a: Math.abs(this.bank) * 0.55 + this.boostHeat * 0.48 + 0.12
      });
      if (this.trailL.length > this.maxTrail) this.trailL.pop();
      if (this.trailR.length > this.maxTrail) this.trailR.pop();

      // Update fluttering red aviator scarf
      const neckX = this.x - cosA * 5;
      const neckY = this.y - sinA * 5;
      this.scarf[0].x = neckX;
      this.scarf[0].y = neckY;

      const segLen = 3.8 + this.boostHeat * 1.0;
      const flutter = Math.sin(this.time * (this.boosting ? 26 : 16)) * (1.8 + this.boostHeat * 1.3);
      for (let i = 1; i < this.scarf.length; i++) {
        const prev = this.scarf[i - 1];
        const curr = this.scarf[i];
        curr.x -= cosA * (this.speed * 0.24 * dt) - perpX * (flutter * i * 0.22 * dt * 6);
        curr.y -= sinA * (this.speed * 0.24 * dt) - perpY * (flutter * i * 0.22 * dt * 6);
        const ddx = curr.x - prev.x;
        const ddy = curr.y - prev.y;
        const d = Math.hypot(ddx, ddy) || 0.001;
        curr.x = prev.x + (ddx / d) * segLen;
        curr.y = prev.y + (ddy / d) * segLen;
      }

      // Emit exhaust steam / afterburner sparks
      this.spawnTimer += dt;
      const interval = this.boosting ? 0.03 : 0.08;
      if (this.spawnTimer >= interval && this.particles.length < 48) {
        this.spawnTimer = 0;
        const tailX = this.x - cosA * 26;
        const tailY = this.y - sinA * 26;
        if (this.boosting) {
          this.particles.push({
            x: tailX + perpX * (Math.random() < 0.5 ? -8 : 8),
            y: tailY + perpY * (Math.random() < 0.5 ? -8 : 8),
            vx: -cosA * 90 + (Math.random() - 0.5) * 28,
            vy: -sinA * 90 + (Math.random() - 0.5) * 28,
            life: 0,
            maxLife: 0.26,
            size: 4 + Math.random() * 3,
            kind: 'spark'
          });
        } else {
          this.particles.push({
            x: tailX + perpX * (Math.random() < 0.5 ? -6 : 6),
            y: tailY + perpY * (Math.random() < 0.5 ? -6 : 6),
            vx: -cosA * 18 + (Math.random() - 0.5) * 14,
            vy: -sinA * 18 + (Math.random() - 0.5) * 14,
            life: 0,
            maxLife: 0.42,
            size: 3 + Math.random() * 2,
            kind: 'smoke'
          });
        }
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'smoke') p.size += dt * 7;
      }
    }

    _firePrimary(targetPt, combat, audio, cfg, cosA, sinA, perpX, perpY, sockets, sScale) {
      let aimAngle = this.angle;
      // Subtle ±22° smart gimbal assist toward nearest enemy segment so mobile dogfighting feels crisp!
      if (targetPt) {
        const toTarget = Math.atan2(targetPt.y - this.y, targetPt.x - this.x);
        const diff = angleDiff(this.angle, toTarget);
        if (Math.abs(diff) < 0.65) {
          aimAngle = this.angle + clamp(diff, -0.38, 0.38);
        }
      }

      const dmgMult = this.dmgMult || 1.0;
      const spdMult = this.projSpeedMult || 1.0;

      if (cfg.front === 'cannon') {
        const mx = this.x + cosA * 34;
        const my = this.y + sinA * 34;
        combat.spawnPlayerBullet(mx, my, aimAngle, 610 * spdMult, Math.round(46 * dmgMult), { kind: 'heavy', r: 7.5, maxLife: 1.25 });
        if (audio && audio.playHeavyCannon) audio.playHeavyCannon();
      } else if (cfg.front === 'gatling') {
        const spread = (Math.random() - 0.5) * 0.14;
        const mx = this.x + cosA * 36;
        const my = this.y + sinA * 36;
        combat.spawnPlayerBullet(mx, my, aimAngle + spread, 780 * spdMult, Math.round(8 * dmgMult), { kind: 'tracer', r: 4.0 });
        if (audio && audio.playGatlingTick) audio.playGatlingTick();
      } else if (cfg.front === 'tesla') {
        const mx = this.x + cosA * 34;
        const my = this.y + sinA * 34;
        combat.spawnPlayerBullet(mx, my, aimAngle, 670 * spdMult, Math.round(26 * dmgMult), { kind: 'lightning', r: 7.0, maxLife: 1.05 });
        if (audio && audio.playTeslaZap) audio.playTeslaZap();
      } else {
        for (const side of [-10, 10]) {
          const mx = this.x + cosA * 22 + perpX * side;
          const my = this.y + sinA * 22 + perpY * side;
          combat.spawnPlayerBullet(mx, my, aimAngle, 740 * spdMult, Math.round(12 * dmgMult), { kind: 'tracer', r: 4.5 });
        }
        if (audio) audio.playPlayerShoot();
      }

      // Wing guns add +2 angled fan rounds synchronized with primary fire!
      if (cfg.side === 'wing_guns') {
        for (const side of [-1, 1]) {
          const wx = this.x - cosA * sockets.sideY * sScale + perpX * (side * sockets.sideX * sScale);
          const wy = this.y - sinA * sockets.sideY * sScale + perpY * (side * sockets.sideX * sScale);
          combat.spawnPlayerBullet(wx, wy, aimAngle + side * 0.14, 720 * spdMult, Math.round(10 * dmgMult), { kind: 'tracer', r: 4.0 });
        }
      }
    }

    _drawRibbon(ctx, pts) {
      if (pts.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < pts.length - 1; i++) {
        const t = 1 - i / pts.length;
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const alpha = p0.a * t * 0.45;
        if (alpha < 0.02) continue;
        ctx.strokeStyle = this.boostHeat > 0.35
          ? 'rgba(255, 244, 210, ' + alpha.toFixed(3) + ')'
          : 'rgba(244, 250, 255, ' + alpha.toFixed(3) + ')';
        ctx.lineWidth = 1.2 + t * 2.5;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawParticles(ctx) {
      if (this.particles.length === 0) return;
      ctx.save();
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const inv = 1 - p.life / p.maxLife;
        if (p.kind === 'smoke') {
          ctx.fillStyle = 'rgba(232, 232, 224, ' + (inv * 0.30).toFixed(3) + ')';
        } else {
          ctx.fillStyle = 'rgba(255, 212, 102, ' + (inv * 0.9).toFixed(3) + ')';
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (p.kind === 'spark' ? inv : 1), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawScarf(ctx) {
      if (this.scarf.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#68161a';
      ctx.lineWidth = 4.4;
      ctx.beginPath();
      ctx.moveTo(this.scarf[0].x, this.scarf[0].y);
      for (let i = 1; i < this.scarf.length; i++) {
        ctx.lineTo(this.scarf[i].x, this.scarf[i].y);
      }
      ctx.stroke();
      ctx.strokeStyle = '#e8413a';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    draw(ctx) {
      if (this.hp <= 0) return;
      this._ensureBakedFresh();

      this._drawRibbon(ctx, this.trailL);
      this._drawRibbon(ctx, this.trailR);
      this.drawParticles(ctx);

      const scale = this.altitude;
      const drawW = this.drawSize * scale;
      const drawH = this.drawSize * scale;
      const blinkSkip = this.invulnTimer > 0 && Math.floor(this.invulnTimer * 18) % 2 === 1;
      const shOff = 30 * this.altitude;

      if (SB.Modular && this.baked && this._hasModularHull()) {
        const bankScaleX = 1 - Math.abs(this.bank) * 0.16;
        const cfg = this.buildConfig;

        // Ground silhouette shadow
        ctx.save();
        ctx.translate(this.x + shOff, this.y + shOff * 1.12);
        ctx.rotate(this.angle + Math.PI * 0.5);
        ctx.scale(bankScaleX, 1);
        ctx.globalAlpha = 0.28;
        ctx.drawImage(this.baked.shadowCanvas, -drawW * 0.44, -drawH * 0.44, drawW * 0.88, drawH * 0.88);
        ctx.restore();

        if (!blinkSkip) {
          ctx.save();
          ctx.translate(this.x, this.y);
          ctx.rotate(this.angle + Math.PI * 0.5);
          ctx.scale(bankScaleX, 1);

          // Subtle boost glow behind fuselage/nozzles
          if (this.boostHeat > 0.08) {
            ctx.fillStyle = 'rgba(255, 198, 86, ' + (0.34 * this.boostHeat).toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(0, drawH * 0.28, 22 * this.boostHeat, 0, Math.PI * 2);
            ctx.fill();
          }

          // Single ultra-fast pre-baked modular aircraft draw!
          ctx.drawImage(this.baked.canvas, -drawW * 0.5, -drawH * 0.5, drawW, drawH);

          // White hit-flash overlay when damaged
          if (this.flashAlpha > 0.03) {
            const fc = this._modFlashCanvas;
            const fctx = this._modFlashCtx;
            fctx.globalCompositeOperation = 'source-over';
            fctx.clearRect(0, 0, 192, 192);
            fctx.drawImage(this.baked.canvas, 0, 0, 192, 192);
            fctx.globalCompositeOperation = 'source-in';
            fctx.fillStyle = '#fff6dc';
            fctx.fillRect(0, 0, 192, 192);
            fctx.globalCompositeOperation = 'source-over';
            ctx.save();
            ctx.globalAlpha = Math.min(0.85, this.flashAlpha);
            ctx.drawImage(fc, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
            ctx.restore();
          }

          // Live animated overlays (propeller, spinning twin rotors, rocket/turbine/pulse flames, 360° turret, shield bubble!)
          const shieldRatio = this.maxShield > 0 ? this.shield / this.maxShield : 0;
          SB.Modular.drawAnimatedOverlays(
            ctx,
            cfg,
            this.sprites,
            this.baked.sockets,
            drawW / 192,
            this.time,
            this.boostHeat,
            this.turretLocalAngle,
            shieldRatio
          );

          ctx.restore();

          if (cfg.cabin === 'ace') {
            this.drawScarf(ctx);
          }

          // Corrosive acid liquid sheen & sizzling ring while poisoned
          if (this.poisonTimer > 0) {
            const pAlpha = 0.28 + 0.14 * Math.sin(this.time * 18);
            ctx.save();
            ctx.fillStyle = 'rgba(116, 255, 58, ' + pAlpha.toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(this.x, this.y, 26, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(182, 255, 92, ' + (pAlpha + 0.25).toFixed(3) + ')';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.arc(this.x, this.y, 28, this.time * 3, this.time * 3 + Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }
      } else {
        // Fallback to classic Albatroz sprite strip while modular parts finish loading
        let frameIdx = 0;
        if (this.boosting) frameIdx = 3;
        else if (this.bank < -0.24) frameIdx = 1;
        else if (this.bank > 0.24) frameIdx = 2;
        const fbW = 78 * scale;
        const fbH = 78 * scale;

        ctx.save();
        ctx.translate(this.x + shOff, this.y + shOff * 1.12);
        ctx.rotate(this.angle + Math.PI * 0.5);
        this.sprites.drawShadow(ctx, 'player_albatroz', frameIdx, 4, fbW * 0.86, fbH * 0.86, 0.28);
        ctx.restore();

        if (!blinkSkip) {
          ctx.save();
          ctx.translate(this.x, this.y);
          ctx.rotate(this.angle + Math.PI * 0.5);
          if (!this.sprites.drawFrame(ctx, 'player_albatroz', frameIdx, 4, fbW, fbH, this.flashAlpha)) {
            ctx.fillStyle = '#d9483a';
            ctx.beginPath();
            ctx.moveTo(0, -24);
            ctx.lineTo(18, 16);
            ctx.lineTo(-18, 16);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          this.drawScarf(ctx);
        }
      }

      // Subtle glowing ring while hooked
      if (this.invulnTimer <= 0 && this.hooked) {
        ctx.save();
        ctx.strokeStyle = '#ffbc42';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(this.x, this.y, 18 + Math.sin(this.time * 30) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  SB.Aircraft = {
    Aircraft
  };
})(window.Skybirds = window.Skybirds || {});
