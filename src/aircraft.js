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
    constructor(x, y, sprites) {
      this.x = x || 0;
      this.y = y || 0;
      this.sprites = sprites;
      this.angle = -Math.PI * 0.25;
      this.speed = 195;
      this.cruiseSpeed = 205;
      this.boostSpeed = 400;
      this.minSpeed = 105;

      this.drawSize = 78;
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

      // Weapon
      this.fireCooldown = 0;
      this.fireInterval = 0.14;
      this.autoFire = true;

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
    }

    reset(x = 0, y = 0) {
      this.x = x;
      this.y = y;
      this.angle = -Math.PI * 0.25;
      this.bank = 0;
      this.hp = this.maxHp;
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
      this.trailL.length = 0;
      this.trailR.length = 0;
      this.particles.length = 0;
      for (let i = 0; i < this.scarf.length; i++) {
        this.scarf[i].x = x - i * 4;
        this.scarf[i].y = y;
      }
    }

    applyPoison(duration = 5.0, dps = 4) {
      this.poisonTimer = Math.max(this.poisonTimer, duration);
      this.poisonDps = dps;
      if (this.poisonTickTimer <= 0) this.poisonTickTimer = 0.9;
    }

    applyKnockback(vx, vy) {
      this.kbVx += vx;
      this.kbVy += vy;
    }

    takeDamage(amount, srcX, srcY, combat, audio, label) {
      if (this.invulnTimer > 0 || this.hp <= 0) return false;
      this.hp = Math.max(0, this.hp - amount);
      this.invulnTimer = 0.65;
      this.flashAlpha = 0.85;
      if (combat) {
        combat.spawnSparks(this.x, this.y, 10, '#ff8e4a', 70, 210);
        combat.spawnFloatText(this.x, this.y - 24, label || ('-' + amount), '#ff7866', 1.05);
        combat.addShake(7.5, 0.25);
      }
      if (audio) audio.playPlayerHit();
      if (this.hp <= 0 && combat) {
        combat.spawnExplosion(this.x, this.y, 1.25);
        if (audio) audio.playExplosion(1.1);
      }
      return true;
    }

    update(dt, input, targets, combat, audio) {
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
        const maxTurn = this.boosting ? 3.05 : 3.65;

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
          this.boostFuel = Math.max(0, this.boostFuel - dt * 0.34);
        } else {
          this.boosting = false;
          this.boostFuel = Math.min(1, this.boostFuel + dt * 0.28);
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

      // Normalize active target list for auto/manual twin cannons (bosses + kamikaze drones)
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

      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      const shouldFire = this.hp > 0 && combat && nearestPt && (this.autoFire || input.fire);
      if (shouldFire && this.fireCooldown <= 0) {
        if (!this.autoFire || nearestDist < 720) {
          this._fireCannons(nearestPt, combat, audio);
          this.fireCooldown = this.fireInterval;
        }
      }

      // Gentle altitude float
      this.altitude = 1.0 + Math.sin(this.time * 2.2) * 0.03 + this.boostHeat * 0.05;

      const cosA = Math.cos(this.angle);
      const sinA = Math.sin(this.angle);
      const perpX = -sinA;
      const perpY = cosA;
      const tipSpan = 28 * (1 - Math.abs(this.bank) * 0.14);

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

    _fireCannons(targetPt, combat, audio) {
      let aimAngle = this.angle;
      // Subtle ±22° smart gimbal assist toward nearest enemy segment so mobile dogfighting feels crisp!
      if (targetPt) {
        const toTarget = Math.atan2(targetPt.y - this.y, targetPt.x - this.x);
        const diff = angleDiff(this.angle, toTarget);
        if (Math.abs(diff) < 0.65) {
          aimAngle = this.angle + clamp(diff, -0.38, 0.38);
        }
      }

      const cosA = Math.cos(this.angle);
      const sinA = Math.sin(this.angle);
      const perpX = -sinA;
      const perpY = cosA;

      for (const side of [-11, 11]) {
        const mx = this.x + cosA * 16 + perpX * side;
        const my = this.y + sinA * 16 + perpY * side;
        combat.spawnPlayerBullet(mx, my, aimAngle, 740, 12);
      }
      if (audio) audio.playPlayerShoot();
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

      this._drawRibbon(ctx, this.trailL);
      this._drawRibbon(ctx, this.trailR);
      this.drawParticles(ctx);

      // Select crisp PNG sprite sheet frame: [0: level, 1: bankLeft, 2: bankRight, 3: boost]
      let frameIdx = 0;
      if (this.boosting) frameIdx = 3;
      else if (this.bank < -0.24) frameIdx = 1;
      else if (this.bank > 0.24) frameIdx = 2;

      const scale = this.altitude;
      const drawW = this.drawSize * scale;
      const drawH = this.drawSize * scale;
      const blinkSkip = this.invulnTimer > 0 && Math.floor(this.invulnTimer * 18) % 2 === 1;

      // Ground silhouette shadow
      const shOff = 30 * this.altitude;
      ctx.save();
      ctx.translate(this.x + shOff, this.y + shOff * 1.12);
      ctx.rotate(this.angle + Math.PI * 0.5);
      this.sprites.drawShadow(ctx, 'player_albatroz', frameIdx, 4, drawW * 0.86, drawH * 0.86, 0.28);
      ctx.restore();

      // Main illustrated biplane sprite
      if (!blinkSkip) {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle + Math.PI * 0.5);
        // Subtle boost glow behind exhaust nozzles
        if (this.boostHeat > 0.08) {
          ctx.fillStyle = 'rgba(255, 198, 86, ' + (0.35 * this.boostHeat).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(0, drawH * 0.28, 22 * this.boostHeat, 0, Math.PI * 2);
          ctx.fill();
        }
        if (!this.sprites.drawFrame(ctx, 'player_albatroz', frameIdx, 4, drawW, drawH, this.flashAlpha)) {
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
