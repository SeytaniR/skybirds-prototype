(function (SB) {
  'use strict';

  /**
   * Manages projectiles (player bullets & enemy bullet-hell orbs/shells),
   * explosions, sparks, shockwave rings, floating damage numbers, and screen shake.
   */
  class CombatManager {
    constructor() {
      this.playerBullets = [];
      this.enemyBullets = [];
      this.vfx = [];
      this.floats = [];
      this.shakeMag = 0;
      this.shakeTime = 0;
    }

    reset() {
      this.playerBullets.length = 0;
      this.enemyBullets.length = 0;
      this.vfx.length = 0;
      this.floats.length = 0;
      this.shakeMag = 0;
      this.shakeTime = 0;
    }

    addShake(amount, duration = 0.22) {
      if (amount > this.shakeMag || this.shakeTime <= 0) {
        this.shakeMag = Math.max(this.shakeMag, amount);
        this.shakeTime = Math.max(this.shakeTime, duration);
      }
    }

    getShakeOffset() {
      if (this.shakeTime <= 0 || this.shakeMag < 0.2) return [0, 0];
      return [
        (Math.random() * 2 - 1) * this.shakeMag,
        (Math.random() * 2 - 1) * this.shakeMag
      ];
    }

    spawnPlayerBullet(x, y, angle, speed = 720, damage = 12, opts) {
      const kind = (opts && opts.kind) || 'tracer';
      const defaultLife = kind === 'heavy' ? 1.25 : kind === 'missile' ? 2.4 : kind === 'mine' ? 9.0 : kind === 'flame' ? 0.34 : kind === 'flamer' ? 0.48 : kind === 'arc_pulse' ? 0.36 : 1.05;
      const defaultR = kind === 'heavy' ? 7.5 : kind === 'missile' ? 6 : kind === 'mine' ? 10 : kind === 'flame' ? 12 : kind === 'flamer' ? 9 : kind === 'arc_pulse' ? 12 : kind === 'lightning' ? 7 : 4.5;
      this.playerBullets.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle,
        speed,
        damage,
        kind,
        life: 0,
        maxLife: (opts && opts.maxLife) || defaultLife,
        r: (opts && opts.r) || defaultR,
        turnRate: (opts && opts.turnRate) || 4.2,
        aoeRadius: (opts && opts.aoeRadius) || 126
      });
    }

    spawnLightningArc(x1, y1, x2, y2, color = '#76f2ff') {
      if (this.vfx.length > 210) return;
      this.vfx.push({
        kind: 'lightning_arc',
        x1, y1, x2, y2,
        color,
        seed: Math.random() * 100,
        life: 0,
        maxLife: 0.22
      });
    }

    _chainLightning(hx, hy, baseDmg, aircraft, bossList, kamikaze, audio) {
      const chainDmg = Math.max(4, Math.round(baseDmg * 0.6));
      const maxRange = 235;
      let chains = 0;

      if (kamikaze && kamikaze.drones.length > 0) {
        for (let k = kamikaze.drones.length - 1; k >= 0 && chains < 2; k--) {
          const dr = kamikaze.drones[k];
          if (!dr || dr.hp <= 0) continue;
          const d = Math.hypot(dr.x - hx, dr.y - hy);
          if (d > 24 && d <= maxRange) {
            this.spawnLightningArc(hx, hy, dr.x, dr.y, '#6ef0ff');
            dr.hp -= chainDmg;
            dr.flash = 0.85;
            if (dr.hp <= 0) {
              kamikaze.detonateDrone(k, aircraft, bossList, this, audio, 'RAIO!');
            }
            chains++;
          }
        }
      }
      for (let j = 0; j < bossList.length && chains < 2; j++) {
        const target = bossList[j];
        if (!target || !target.active || target.defeated || target.hp <= 0) continue;
        const pt = target.getClosestPoint ? target.getClosestPoint(hx, hy) : { x: target.x, y: target.y };
        if (!pt) continue;
        const d = Math.hypot(pt.x - hx, pt.y - hy);
        if (d > 26 && d <= maxRange) {
          this.spawnLightningArc(hx, hy, pt.x, pt.y, '#6ef0ff');
          if (target.checkBulletHit) {
            target.checkBulletHit(pt.x, pt.y, 18, chainDmg, this, audio);
          } else {
            target.takeDamage(chainDmg, hx, hy, this, audio);
          }
          chains++;
        }
      }
    }

    _findNearestTarget(x, y, bossList, kamikaze) {
      let best = null;
      let bestDist = Infinity;
      if (kamikaze && kamikaze.drones.length > 0) {
        const pt = kamikaze.getClosestPoint(x, y);
        if (pt) {
          const d = Math.hypot(pt.x - x, pt.y - y);
          if (d < bestDist) {
            bestDist = d;
            best = pt;
          }
        }
      }
      for (let j = 0; j < bossList.length; j++) {
        const target = bossList[j];
        if (!target || !target.active || target.defeated || target.hp <= 0) continue;
        const pt = target.getClosestPoint ? target.getClosestPoint(x, y) : { x: target.x, y: target.y };
        if (!pt) continue;
        const d = Math.hypot(pt.x - x, pt.y - y);
        if (d < bestDist) {
          bestDist = d;
          best = pt;
        }
      }
      return best;
    }

    _detonateMine(b, aircraft, bossList, kamikaze, audio) {
      const R = b.aoeRadius || 126;
      this.spawnExplosion(b.x, b.y, 0.9);
      this.addShake(4.2, 0.22);
      if (audio) audio.playExplosion(0.85);

      if (kamikaze && kamikaze.drones.length > 0) {
        for (let k = kamikaze.drones.length - 1; k >= 0; k--) {
          const dr = kamikaze.drones[k];
          if (!dr || dr.hp <= 0) continue;
          if (Math.hypot(dr.x - b.x, dr.y - b.y) <= R + dr.radius) {
            dr.hp -= b.damage;
            dr.flash = 0.9;
            if (dr.hp <= 0) {
              kamikaze.detonateDrone(k, aircraft, bossList, this, audio, 'MINA!');
            }
          }
        }
      }
      for (let j = 0; j < bossList.length; j++) {
        const target = bossList[j];
        if (!target || !target.active || target.defeated || target.hp <= 0) continue;
        const pt = target.getClosestPoint ? target.getClosestPoint(b.x, b.y) : { x: target.x, y: target.y };
        if (!pt) continue;
        if (Math.hypot(pt.x - b.x, pt.y - b.y) <= R + (target.radius || 28)) {
          if (target.checkBulletHit) {
            target.checkBulletHit(pt.x, pt.y, R * 0.45, b.damage, this, audio);
          } else {
            target.takeDamage(b.damage, b.x, b.y, this, audio);
          }
        }
      }
    }

    spawnEnemyBullet(x, y, angle, speed, damage, radius, kind) {
      this.enemyBullets.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle,
        damage: damage || 14,
        r: radius || 7,
        kind: kind || 'orb', // 'orb' | 'shell'
        life: 0,
        maxLife: kind === 'shell' ? 2.6 : 3.2
      });
    }

    spawnSparks(x, y, count, color, speedMin = 60, speedMax = 210) {
      if (this.vfx.length > 180) return;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = speedMin + Math.random() * (speedMax - speedMin);
        this.vfx.push({
          kind: 'spark',
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          size: 2.2 + Math.random() * 2.8,
          color: color || '#ffd478',
          life: 0,
          maxLife: 0.22 + Math.random() * 0.24
        });
      }
    }

    spawnExplosion(x, y, scale = 1.0) {
      // Shockwave ring
      this.vfx.push({
        kind: 'ring',
        x, y,
        r0: 8 * scale,
        r1: 72 * scale,
        color: '#ffd882',
        life: 0,
        maxLife: 0.42
      });
      // Fireballs
      const puffs = Math.round(9 * scale);
      for (let i = 0; i < puffs; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (28 + Math.random() * 95) * scale;
        this.vfx.push({
          kind: 'fire',
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          size: (10 + Math.random() * 14) * scale,
          life: 0,
          maxLife: 0.36 + Math.random() * 0.34
        });
      }
      this.spawnSparks(x, y, Math.round(12 * scale), '#ffe48a', 90 * scale, 260 * scale);
    }

    spawnSmoke(x, y, vx, vy, size = 8, life = 0.65) {
      if (this.vfx.length > 200) return;
      this.vfx.push({
        kind: 'smoke',
        x, y,
        vx: vx || (Math.random() - 0.5) * 20,
        vy: vy || (Math.random() - 0.5) * 20,
        size,
        life: 0,
        maxLife: life
      });
    }

    spawnFloatText(x, y, text, color = '#fff0b8', scale = 1.0) {
      this.floats.push({
        x: x + (Math.random() - 0.5) * 16,
        y,
        vy: -52,
        text,
        color,
        scale,
        life: 0,
        maxLife: 0.72
      });
    }

    update(dt, aircraft, bosses, audio, kamikaze) {
      // Decay screen shake
      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dt);
        this.shakeMag *= Math.max(0, 1 - dt * 8.5);
        if (this.shakeTime === 0) this.shakeMag = 0;
      }

      const bossList = Array.isArray(bosses) ? bosses : (bosses ? [bosses] : []);

      // Update player bullets & check hits against all active bosses AND kamikaze drones
      for (let i = this.playerBullets.length - 1; i >= 0; i--) {
        const b = this.playerBullets[i];
        b.life += dt;

        if (b.life >= b.maxLife) {
          if (b.kind === 'mine') {
            this._detonateMine(b, aircraft, bossList, kamikaze, audio);
          }
          this.playerBullets.splice(i, 1);
          continue;
        }

        if (b.kind === 'missile') {
          const target = this._findNearestTarget(b.x, b.y, bossList, kamikaze);
          if (target) {
            const desired = Math.atan2(target.y - b.y, target.x - b.x);
            let diff = (desired - b.angle) % (Math.PI * 2);
            if (diff > Math.PI) diff -= Math.PI * 2;
            if (diff < -Math.PI) diff += Math.PI * 2;
            const maxStep = (b.turnRate || 4.2) * dt;
            b.angle += Math.max(-maxStep, Math.min(maxStep, diff));
          }
          const spd = b.speed || 460;
          b.vx = Math.cos(b.angle) * spd;
          b.vy = Math.sin(b.angle) * spd;
          if (Math.random() < 0.65) {
            this.spawnSmoke(b.x - Math.cos(b.angle) * 8, b.y - Math.sin(b.angle) * 8, 0, 0, 4.0, 0.28);
          }
        } else if (b.kind === 'mine') {
          const damp = Math.pow(0.06, dt);
          b.vx *= damp;
          b.vy *= damp;
          b.angle += dt * 1.4;
        } else if (b.kind === 'flame') {
          b.vx *= Math.pow(0.18, dt);
          b.vy *= Math.pow(0.18, dt);
          b.r += dt * 18;
        } else if (b.kind === 'flamer') {
          b.vx *= Math.pow(0.28, dt);
          b.vy *= Math.pow(0.28, dt);
          b.r += dt * 24;
        } else if (b.kind === 'arc_pulse') {
          b.vx *= Math.pow(0.22, dt);
          b.vy *= Math.pow(0.22, dt);
          b.r += dt * 10;
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // Proximity detonation for aerial mines
        if (b.kind === 'mine') {
          if (b.life > 0.35) {
            const nearest = this._findNearestTarget(b.x, b.y, bossList, kamikaze);
            if (nearest && Math.hypot(nearest.x - b.x, nearest.y - b.y) <= 58) {
              this._detonateMine(b, aircraft, bossList, kamikaze, audio);
              this.playerBullets.splice(i, 1);
            }
          }
          continue;
        }

        let hit = false;
        if (kamikaze && kamikaze.drones.length > 0) {
          if (kamikaze.checkBulletHit(b.x, b.y, b.r, b.damage, aircraft, bossList, this, audio)) {
            hit = true;
          }
        }
        if (!hit) {
          for (let j = 0; j < bossList.length; j++) {
            const target = bossList[j];
            if (!target || !target.active || target.defeated || target.hp <= 0) continue;
            if (target.checkBulletHit) {
              if (target.checkBulletHit(b.x, b.y, b.r, b.damage, this, audio)) {
                hit = true;
                break;
              }
            } else {
              const dx = b.x - target.x;
              const dy = b.y - target.y;
              const hitR = target.radius + b.r;
              if (dx * dx + dy * dy <= hitR * hitR) {
                target.takeDamage(b.damage, b.x, b.y, this, audio);
                hit = true;
                break;
              }
            }
          }
        }
        if (hit) {
          if (b.kind === 'heavy') {
            this.spawnExplosion(b.x, b.y, 0.48);
            this.addShake(2.4, 0.12);
          } else if (b.kind === 'missile') {
            this.spawnExplosion(b.x, b.y, 0.56);
            this.addShake(2.8, 0.14);
          } else if (b.kind === 'lightning') {
            this.spawnSparks(b.x, b.y, 7, '#7cf4ff', 60, 190);
            this._chainLightning(b.x, b.y, b.damage, aircraft, bossList, kamikaze, audio);
          } else if (b.kind === 'arc_pulse') {
            this.spawnSparks(b.x, b.y, 5, '#7cf4ff', 40, 140);
          }
          this.playerBullets.splice(i, 1);
        }
      }

      // Update enemy bullet-hell projectiles & check hits against player (generous fair hitbox!)
      const pAlive = aircraft && aircraft.hp > 0;
      for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
        const b = this.enemyBullets[i];
        b.life += dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        if (b.kind === 'shell' && Math.random() < 0.45) {
          this.spawnSmoke(b.x - Math.cos(b.angle) * 8, b.y - Math.sin(b.angle) * 8, 0, 0, 4.5, 0.25);
        }

        if (b.life >= b.maxLife) {
          this.enemyBullets.splice(i, 1);
          continue;
        }

        if (pAlive) {
          const dx = b.x - aircraft.x;
          const dy = b.y - aircraft.y;
          const hitR = aircraft.hitboxRadius + b.r * 0.78;
          if (dx * dx + dy * dy <= hitR * hitR) {
            aircraft.takeDamage(b.damage, b.x, b.y, this, audio, 'TIRO!');
            this.spawnExplosion(b.x, b.y, b.kind === 'shell' ? 0.65 : 0.36);
            this.enemyBullets.splice(i, 1);
          }
        }
      }

      // Update VFX particles
      for (let i = this.vfx.length - 1; i >= 0; i--) {
        const p = this.vfx[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.vfx.splice(i, 1);
          continue;
        }
        if (p.kind !== 'ring') {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.kind === 'smoke') {
            p.size += dt * 13;
          } else if (p.kind === 'fire') {
            p.vx *= 0.94;
            p.vy *= 0.94;
          }
        }
      }

      // Update floating damage text
      for (let i = this.floats.length - 1; i >= 0; i--) {
        const f = this.floats[i];
        f.life += dt;
        f.y += f.vy * dt;
        f.vy *= 0.92;
        if (f.life >= f.maxLife) {
          this.floats.splice(i, 1);
        }
      }
    }

    drawProjectiles(ctx) {
      // Player modular projectiles: tracer, heavy shell, homing missile, proximity mine, turbo flame
      if (this.playerBullets.length > 0) {
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 0; i < this.playerBullets.length; i++) {
          const b = this.playerBullets[i];
          const k = b.kind || 'tracer';
          if (k === 'heavy') {
            ctx.save();
            ctx.translate(b.x, b.y);
            ctx.rotate(b.angle);
            ctx.fillStyle = 'rgba(255, 132, 34, 0.45)';
            ctx.beginPath();
            ctx.ellipse(-4, 0, 15, 9, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#3a2214';
            ctx.strokeStyle = '#ffbc48';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(0, 0, 10, 5.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fff8c8';
            ctx.beginPath();
            ctx.arc(4, 0, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else if (k === 'missile') {
            ctx.save();
            ctx.translate(b.x, b.y);
            ctx.rotate(b.angle);
            // Exhaust tail
            ctx.fillStyle = '#ff9830';
            ctx.beginPath();
            ctx.moveTo(-6, -3);
            ctx.lineTo(-16, 0);
            ctx.lineTo(-6, 3);
            ctx.closePath();
            ctx.fill();
            // Missile body
            ctx.fillStyle = '#d8d2c4';
            ctx.strokeStyle = '#2d241c';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(9, 0);
            ctx.lineTo(-6, -3.5);
            ctx.lineTo(-6, 3.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            // Red nose tip
            ctx.fillStyle = '#e83e32';
            ctx.beginPath();
            ctx.arc(5, 0, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else if (k === 'mine') {
            const pulse = 0.5 + 0.5 * Math.sin(b.life * 10);
            ctx.save();
            ctx.translate(b.x, b.y);
            // Faint proximity warning ring
            ctx.strokeStyle = 'rgba(255, 168, 56, ' + (0.22 + pulse * 0.25).toFixed(3) + ')';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.arc(0, 0, 28 + pulse * 4, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            // Iron naval-style aerial mine body with spikes
            ctx.rotate(b.angle);
            ctx.fillStyle = '#2c343a';
            ctx.strokeStyle = '#d8b468';
            ctx.lineWidth = 1.6;
            for (let s = 0; s < 6; s++) {
              const sa = (s * Math.PI) / 3;
              ctx.beginPath();
              ctx.moveTo(Math.cos(sa) * 7, Math.sin(sa) * 7);
              ctx.lineTo(Math.cos(sa) * 13, Math.sin(sa) * 13);
              ctx.stroke();
            }
            ctx.beginPath();
            ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            // Blinking amber beacon
            ctx.fillStyle = pulse > 0.55 ? '#ff5030' : '#ffcf56';
            ctx.beginPath();
            ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else if (k === 'flame' || k === 'flamer') {
            const inv = 1 - b.life / b.maxLife;
            ctx.fillStyle = inv > 0.55
              ? 'rgba(255, 236, 128, ' + (inv * 0.80).toFixed(3) + ')'
              : inv > 0.25
                ? 'rgba(255, 118, 28, ' + (inv * 0.76).toFixed(3) + ')'
                : 'rgba(196, 48, 24, ' + (inv * 0.65).toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.r * (0.65 + (1 - inv) * 0.55), 0, Math.PI * 2);
            ctx.fill();
          } else if (k === 'lightning') {
            const tx = b.x - Math.cos(b.angle) * 20;
            const ty = b.y - Math.sin(b.angle) * 20;
            ctx.strokeStyle = 'rgba(68, 224, 255, 0.55)';
            ctx.lineWidth = 8.5;
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();

            ctx.strokeStyle = '#78f4ff';
            ctx.lineWidth = 4.2;
            ctx.stroke();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(b.x, b.y, 4.2, 0, Math.PI * 2);
            ctx.fill();
          } else if (k === 'arc_pulse') {
            const inv = 1 - b.life / b.maxLife;
            ctx.fillStyle = 'rgba(64, 224, 255, ' + (inv * 0.68).toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(232, 252, 255, ' + (inv * 0.85).toFixed(3) + ')';
            ctx.lineWidth = 2.0;
            ctx.stroke();
          } else {
            const tx = b.x - Math.cos(b.angle) * 14;
            const ty = b.y - Math.sin(b.angle) * 14;
            ctx.strokeStyle = '#ffbc38';
            ctx.lineWidth = 4.6;
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();

            ctx.strokeStyle = '#fff9d6';
            ctx.lineWidth = 2.0;
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // High-contrast Steambirds-style enemy bullet-hell projectiles
      if (this.enemyBullets.length > 0) {
        ctx.save();
        for (let i = 0; i < this.enemyBullets.length; i++) {
          const b = this.enemyBullets[i];
          if (b.kind === 'shell') {
            ctx.save();
            ctx.translate(b.x, b.y);
            ctx.rotate(b.angle);
            // Outer glow
            ctx.fillStyle = 'rgba(255, 92, 34, 0.42)';
            ctx.beginPath();
            ctx.ellipse(-2, 0, b.r * 2.1, b.r * 1.45, 0, 0, Math.PI * 2);
            ctx.fill();
            // Dark iron artillery shell body
            ctx.fillStyle = '#2d1c16';
            ctx.strokeStyle = '#ff9836';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(0, 0, b.r * 1.45, b.r * 0.85, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            // Bright hot nose core
            ctx.fillStyle = '#fff4b8';
            ctx.beginPath();
            ctx.arc(b.r * 0.65, 0, b.r * 0.42, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else {
            // Classic glowing magenta-orange bullet-hell orb with crisp white center
            ctx.fillStyle = 'rgba(255, 58, 72, 0.36)';
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.r * 1.5, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#ff4438';
            ctx.strokeStyle = '#3a0c12';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#fff4d2';
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.r * 0.46, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    drawVfx(ctx) {
      if (this.vfx.length === 0 && this.floats.length === 0) return;
      ctx.save();
      for (let i = 0; i < this.vfx.length; i++) {
        const p = this.vfx[i];
        const t = p.life / p.maxLife;
        const inv = 1 - t;
        if (p.kind === 'ring') {
          const r = p.r0 + (p.r1 - p.r0) * (1 - inv * inv);
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = inv * 0.85;
          ctx.lineWidth = 2 + inv * 4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.kind === 'lightning_arc') {
          ctx.globalAlpha = inv;
          ctx.strokeStyle = p.color || '#72f2ff';
          ctx.lineWidth = 4.0 * inv + 1.0;
          ctx.beginPath();
          ctx.moveTo(p.x1, p.y1);
          const segs = 5;
          const dx = p.x2 - p.x1;
          const dy = p.y2 - p.y1;
          const len = Math.hypot(dx, dy) || 1;
          const px = -dy / len;
          const py = dx / len;
          for (let s = 1; s < segs; s++) {
            const u = s / segs;
            const j = Math.sin(p.seed + s * 12.7 + p.life * 60) * 16;
            ctx.lineTo(p.x1 + dx * u + px * j, p.y1 + dy * u + py * j);
          }
          ctx.lineTo(p.x2, p.y2);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6 * inv + 0.5;
          ctx.stroke();
        } else if (p.kind === 'fire') {
          ctx.globalAlpha = inv * 0.9;
          ctx.fillStyle = t < 0.35 ? '#fff2b2' : t < 0.7 ? '#f78d2e' : '#b83424';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.45 + inv * 0.75), 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'smoke') {
          ctx.globalAlpha = inv * 0.36;
          ctx.fillStyle = '#383838';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'spark') {
          ctx.globalAlpha = inv;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * inv + 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // Floating damage numbers
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < this.floats.length; i++) {
        const f = this.floats[i];
        const inv = 1 - f.life / f.maxLife;
        ctx.globalAlpha = Math.min(1, inv * 1.4);
        ctx.font = '900 ' + Math.round(13 * f.scale) + 'px sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(12, 16, 22, 0.9)';
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.restore();
    }
  }

  SB.Combat = {
    CombatManager
  };
})(window.Skybirds = window.Skybirds || {});
