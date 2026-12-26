(function (SB) {
  'use strict';

  const { clamp, lerp } = SB.Noise;

  function angleDiff(from, to) {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /**
   * "Centopeia Ácida" — Giant Articulated Robotic Centipede Sky-Leviathan
   * - ZERO projectiles / no shooting!
   * - 12 articulated PNG sprite segments (head + 10 legged acid-tank bodies + twin-stinger tail).
   * - Moves in menacing patterned zigzag routes always aiming at the player.
   * - Colliding with any segment deals impact damage AND coats the player's plane
   *   in corrosive green acid (damage-over-time for 5s).
   */
  class CentipedeBoss {
    constructor(sprites) {
      this.sprites = sprites;
      this.id = 'centipede';
      this.name = 'CENTOPEIA ÁCIDA';
      this.maxHp = 1100;
      this.hp = this.maxHp;
      this.active = false;
      this.defeated = false;

      this.segCount = 12;
      this.segSpacing = 44;
      this.headSize = 86;
      this.bodySize = 82;
      this.tailSize = 74;

      // Primary reference coordinates (head)
      this.x = 0;
      this.y = 0;
      this.radius = 28;
      this.angle = Math.PI * 0.5;
      this.speed = 225;

      // Spine array: segments[0] = head, segments[1..10] = body, segments[11] = tail
      this.segments = [];
      for (let i = 0; i < this.segCount; i++) {
        this.segments.push({
          x: 0,
          y: 0,
          angle: Math.PI * 0.5,
          radius: i === 0 ? 27 : (i === this.segCount - 1 ? 15 : 21),
          flash: 0
        });
      }

      // Patterned AI state machine:
      // 'ZIGZAG_STALK' | 'SWOOP_TELEGRAPH' | 'ZIGZAG_LUNGE' | 'COIL_LOOP'
      this.state = 'ZIGZAG_STALK';
      this.stateTimer = 3.2;
      this.phase = 0;
      this.swoopBaseAngle = 0;
      this.coilTurnDir = 1;
      this.zigDir = 1;

      this.dripTimer = 0;
      this.deathTimer = 0;
      this.deathIdx = 0;
      this.deathStepTimer = 0;
      this.smokeTimer = 0;
    }

    spawn(x, y, playerAngle) {
      this.x = x;
      this.y = y;
      this.hp = this.maxHp;
      this.active = true;
      this.defeated = false;
      this.deathTimer = 0;
      this.deathIdx = 0;
      this.deathStepTimer = 0;

      // Enter pointing generally toward the player
      this.angle = (playerAngle || 0) + Math.PI;
      const backX = -Math.cos(this.angle);
      const backY = -Math.sin(this.angle);
      for (let i = 0; i < this.segCount; i++) {
        const s = this.segments[i];
        s.x = x + backX * i * this.segSpacing;
        s.y = y + backY * i * this.segSpacing;
        s.angle = this.angle;
        s.flash = 0;
      }

      this.state = 'ZIGZAG_STALK';
      this.stateTimer = 2.8;
      this.phase = 0;
      this.swoopBaseAngle = this.angle;
      this.coilTurnDir = Math.random() < 0.5 ? 1 : -1;
      this.zigDir = 1;
      this.speed = 215;
    }

    deactivate() {
      this.active = false;
    }

    getStateLabel() {
      switch (this.state) {
        case 'SWOOP_TELEGRAPH': return { text: 'ROTA ZIGZAG TRAVADA!', danger: true };
        case 'ZIGZAG_LUNGE': return { text: 'ATAQUE ZIGZAG ÁCIDO!', danger: true };
        case 'COIL_LOOP': return { text: 'CONTORNANDO', danger: false };
        default: return { text: 'CAÇANDO EM ZIGZAG', danger: false };
      }
    }

    getClosestPoint(px, py) {
      let best = this.segments[0];
      let bestD2 = Infinity;
      for (let i = 0; i < this.segments.length; i++) {
        const s = this.segments[i];
        const dx = s.x - px;
        const dy = s.y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = s;
        }
      }
      return best;
    }

    /**
     * Multi-segment bullet hit detection.
     * Head shots deal 1.25x critical damage!
     */
    checkBulletHit(bx, by, br, baseDmg, combat, audio) {
      if (!this.active || this.defeated) return false;
      for (let i = 0; i < this.segments.length; i++) {
        const s = this.segments[i];
        const dx = bx - s.x;
        const dy = by - s.y;
        const hitR = s.radius + br;
        if (dx * dx + dy * dy <= hitR * hitR) {
          const isHead = i === 0;
          const dmg = isHead ? Math.round(baseDmg * 1.25) : baseDmg;
          this.hp = Math.max(0, this.hp - dmg);
          s.flash = 0.85;
          if (combat) {
            combat.spawnSparks(bx, by, isHead ? 5 : 3, isHead ? '#b8ff62' : '#8cff4e', 55, 165);
            if (isHead || Math.random() < 0.35) {
              combat.spawnFloatText(bx, by - 14, isHead ? '-' + dmg + '!' : '-' + dmg, isHead ? '#d2ff68' : '#a6ff78', isHead ? 1.0 : 0.88);
            }
          }
          if (audio) audio.playArmorHit();

          if (this.hp <= 0) {
            this._beginDeath(combat, audio);
          }
          return true;
        }
      }
      return false;
    }

    _beginDeath(combat, audio) {
      this.defeated = true;
      this.deathIdx = 0;
      this.deathStepTimer = 0;
      this.deathTimer = 1.9;
      if (combat) {
        combat.addShake(14, 0.8);
        combat.spawnExplosion(this.segments[0].x, this.segments[0].y, 1.3);
        combat.spawnSparks(this.segments[0].x, this.segments[0].y, 18, '#8eff4e', 90, 260);
      }
      if (audio) audio.playExplosion(1.3);
    }

    update(dt, player, combat, audio) {
      if (!this.active) return;

      this.phase += dt;

      for (let i = 0; i < this.segments.length; i++) {
        if (this.segments[i].flash > 0) {
          this.segments[i].flash = Math.max(0, this.segments[i].flash - dt * 6.0);
        }
      }

      // Dramatic chain-reaction explosion down the 12 segments from head to tail
      if (this.defeated) {
        this.deathTimer -= dt;
        this.deathStepTimer -= dt;
        if (this.deathStepTimer <= 0 && this.deathIdx < this.segments.length) {
          const seg = this.segments[this.deathIdx];
          this.deathStepTimer = 0.11;
          this.deathIdx++;
          if (combat) {
            combat.spawnExplosion(seg.x, seg.y, 0.72);
            combat.spawnSparks(seg.x, seg.y, 8, '#88ff4e', 60, 210);
            combat.addShake(6, 0.18);
          }
          if (audio) audio.playExplosion(0.65);
        }
        if (this.deathTimer <= 0) {
          this.active = false;
        }
        return;
      }

      const head = this.segments[0];
      const dx = player.x - head.x;
      const dy = player.y - head.y;
      const dist = Math.hypot(dx, dy) || 1;
      const angleToPlayer = Math.atan2(dy, dx);

      // Low-HP acid steam damage puffs
      if (this.hp < this.maxHp * 0.45) {
        this.smokeTimer += dt;
        if (this.smokeTimer > 0.14) {
          this.smokeTimer = 0;
          const idx = 1 + Math.floor(Math.random() * (this.segCount - 2));
          const seg = this.segments[idx];
          combat.spawnSmoke(seg.x, seg.y, (Math.random() - 0.5) * 24, -22, 8, 0.6);
        }
      }

      // Acid droplets dripping from mandibles and twin stinger tail
      this.dripTimer += dt;
      if (this.dripTimer >= (this.state === 'ZIGZAG_LUNGE' ? 0.055 : 0.13) && combat && combat.vfx.length < 180) {
        this.dripTimer = 0;
        const tail = this.segments[this.segCount - 1];
        combat.vfx.push({
          kind: 'spark',
          x: tail.x + (Math.random() - 0.5) * 16,
          y: tail.y + (Math.random() - 0.5) * 16,
          vx: (Math.random() - 0.5) * 26,
          vy: (Math.random() - 0.5) * 26,
          size: 2.8 + Math.random() * 2.5,
          color: '#88ff4e',
          life: 0,
          maxLife: 0.42
        });
        if (this.state === 'ZIGZAG_LUNGE' || Math.random() < 0.45) {
          combat.vfx.push({
            kind: 'spark',
            x: head.x + Math.cos(head.angle) * 26 + (Math.random() - 0.5) * 14,
            y: head.y + Math.sin(head.angle) * 26 + (Math.random() - 0.5) * 14,
            vx: -Math.cos(head.angle) * 35 + (Math.random() - 0.5) * 30,
            vy: -Math.sin(head.angle) * 35 + (Math.random() - 0.5) * 30,
            size: 2.4 + Math.random() * 2.0,
            color: '#b4ff5c',
            life: 0,
            maxLife: 0.34
          });
        }
      }

      // -------------------------------------------------------------
      // Patterned Zigzag Pursuit AI (zero shooting!)
      // -------------------------------------------------------------
      this.stateTimer -= dt;
      let targetAngle = angleToPlayer;
      let targetSpeed = 230;
      let turnRate = 3.6;

      switch (this.state) {
        case 'ZIGZAG_STALK': {
          // Always aims at player while slithering in a wide menacing sinusoidal zigzag
          const zig = Math.sin(this.phase * 3.8) * 0.68;
          targetAngle = angleToPlayer + zig;
          targetSpeed = dist > 560 ? 295 : 225;
          turnRate = 3.9;

          if (this.stateTimer <= 0 && dist < 760) {
            this.state = 'SWOOP_TELEGRAPH';
            this.stateTimer = 0.78;
            this.swoopBaseAngle = angleToPlayer;
            this.zigDir = Math.random() < 0.5 ? 1 : -1;
            if (audio) audio.playCentipedeHiss();
          }
          break;
        }

        case 'SWOOP_TELEGRAPH': {
          // Coils slightly slower while locking zigzag lunge corridor straight through player
          if (this.stateTimer > 0.32) {
            this.swoopBaseAngle = angleToPlayer;
          }
          targetAngle = this.swoopBaseAngle;
          targetSpeed = 108;
          turnRate = 4.6;

          if (this.stateTimer <= 0) {
            this.state = 'ZIGZAG_LUNGE';
            this.stateTimer = 1.65;
            this.phase = 0; // Reset sine phase so lunge follows the telegraphed zigzag!
            if (audio) audio.playCentipedeHiss();
          }
          break;
        }

        case 'ZIGZAG_LUNGE': {
          // Fast aggressive zigzag swoop straight along the aimed corridor!
          const zig = Math.sin(this.phase * 7.2) * 0.62 * this.zigDir;
          // Gentle homing nudge so it feels alive while still very dodgeable
          const slightHome = clamp(angleDiff(this.swoopBaseAngle, angleToPlayer), -0.35, 0.35) * 0.35;
          targetAngle = this.swoopBaseAngle + slightHome + zig;
          targetSpeed = 355;
          turnRate = 6.2;

          if (this.stateTimer <= 0) {
            this.state = 'COIL_LOOP';
            this.stateTimer = 1.25;
            this.coilTurnDir = angleDiff(this.angle, angleToPlayer) >= 0 ? 1 : -1;
          }
          break;
        }

        case 'COIL_LOOP': {
          // Sweeping turnaround arc so the giant articulated body coils dramatically
          targetAngle = this.angle + this.coilTurnDir * 1.45;
          targetSpeed = 245;
          turnRate = 2.6;

          if (this.stateTimer <= 0) {
            this.state = 'ZIGZAG_STALK';
            this.stateTimer = 3.0 + Math.random() * 0.9;
          }
          break;
        }
      }

      const diff = angleDiff(this.angle, targetAngle);
      this.angle += clamp(diff, -turnRate * dt, turnRate * dt);
      this.speed = lerp(this.speed, targetSpeed, Math.min(1, dt * 5.0));

      // Move head
      head.x += Math.cos(this.angle) * this.speed * dt;
      head.y += Math.sin(this.angle) * this.speed * dt;
      head.angle = this.angle;
      this.x = head.x;
      this.y = head.y;

      // Update articulated trailing spine (fixed spacing follow-the-leader chain)
      for (let i = 1; i < this.segments.length; i++) {
        const prev = this.segments[i - 1];
        const curr = this.segments[i];
        const sdx = prev.x - curr.x;
        const sdy = prev.y - curr.y;
        const sDist = Math.hypot(sdx, sdy) || 0.001;
        const segAng = Math.atan2(sdy, sdx);
        curr.angle = segAng;
        curr.x = prev.x - Math.cos(segAng) * this.segSpacing;
        curr.y = prev.y - Math.sin(segAng) * this.segSpacing;
      }

      // Collision check against ALL 12 segments -> impact damage + corrosive acid POISON!
      if (player && player.hp > 0) {
        for (let i = 0; i < this.segments.length; i++) {
          const s = this.segments[i];
          const pdx = player.x - s.x;
          const pdy = player.y - s.y;
          const hitR = s.radius + player.hitboxRadius;
          if (pdx * pdx + pdy * pdy <= hitR * hitR) {
            const isHead = i === 0;
            const dmg = isHead ? 20 : 14;
            const dealt = player.takeDamage(
              dmg,
              s.x,
              s.y,
              combat,
              audio,
              isHead ? 'MORDIDA! -20' : 'VENENO! -14'
            );
            if (dealt) {
              const nd = Math.hypot(pdx, pdy) || 1;
              player.applyKnockback((pdx / nd) * 340, (pdy / nd) * 340);
              // Coat player's plane in corrosive acid (4 HP/sec for 5 seconds = 20 DoT)
              if (player.applyPoison) {
                player.applyPoison(5.0, 4);
              }
              if (combat) {
                combat.spawnSparks(player.x, player.y, 16, '#84ff4e', 75, 240);
                combat.vfx.push({
                  kind: 'ring',
                  x: player.x,
                  y: player.y,
                  r0: 8,
                  r1: 62,
                  color: '#8cff4e',
                  life: 0,
                  maxLife: 0.36
                });
              }
              if (audio) audio.playVenomSplash();
            }
            break;
          }
        }
      }
    }

    drawTelegraph(ctx) {
      if (this.state !== 'SWOOP_TELEGRAPH' || this.defeated) return;
      const head = this.segments[0];
      const cosA = Math.cos(this.swoopBaseAngle);
      const sinA = Math.sin(this.swoopBaseAngle);
      const perpX = -sinA;
      const perpY = cosA;

      ctx.save();
      const pulse = 0.48 + 0.32 * Math.sin(this.phase * 28);
      ctx.strokeStyle = 'rgba(132, 255, 78, ' + pulse.toFixed(3) + ')';
      ctx.lineWidth = 4.5;
      ctx.setLineDash([12, 8]);
      ctx.lineDashOffset = -this.phase * 140;
      ctx.beginPath();
      const steps = 28;
      const totalLen = 540;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const along = 28 + t * totalLen;
        const lateral = Math.sin(t * Math.PI * 4.2) * 36 * this.zigDir;
        const px = head.x + cosA * along + perpX * lateral;
        const py = head.y + sinA * along + perpY * lateral;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Inner crisp bright core line
      ctx.strokeStyle = 'rgba(224, 255, 168, ' + (pulse * 0.9).toFixed(3) + ')';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    draw(ctx) {
      if (!this.active) return;

      this.drawTelegraph(ctx);

      const n = this.segments.length;

      // Ground shadow pass (all segments tail -> head)
      for (let i = n - 1; i >= 0; i--) {
        const s = this.segments[i];
        const frame = i === 0 ? 0 : (i === n - 1 ? 2 : 1);
        const sz = (i === 0 ? this.headSize : (i === n - 1 ? this.tailSize : this.bodySize)) * 0.92;
        ctx.save();
        ctx.translate(s.x + 28, s.y + 34);
        ctx.rotate(s.angle + Math.PI * 0.5);
        this.sprites.drawShadow(ctx, 'centipede_parts', frame, 3, sz, sz, 0.28);
        ctx.restore();
      }

      // Main articulated sprite pass (tail -> body -> head so armor plates overlap cleanly!)
      for (let i = n - 1; i >= 0; i--) {
        const s = this.segments[i];
        const frame = i === 0 ? 0 : (i === n - 1 ? 2 : 1);
        const sz = i === 0 ? this.headSize : (i === n - 1 ? this.tailSize : this.bodySize);

        // Subtle alternating mechanical leg skitter sway on body segments
        const sway = (i > 0 && i < n - 1)
          ? Math.sin(this.phase * (this.state === 'ZIGZAG_LUNGE' ? 22 : 13) + i * 1.15) * 0.09
          : 0;
        const scaleX = 1 + (i > 0 && i < n - 1 ? Math.sin(this.phase * 16 + i * 1.4) * 0.04 : 0);

        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle + Math.PI * 0.5 + sway);
        ctx.scale(scaleX, 1);

        // Subtle toxic acid aura beneath head & tail
        if (i === 0 || i === n - 1) {
          ctx.fillStyle = this.state === 'ZIGZAG_LUNGE'
            ? 'rgba(132, 255, 74, 0.28)'
            : 'rgba(116, 255, 68, 0.16)';
          ctx.beginPath();
          ctx.arc(0, i === 0 ? -12 : 12, sz * 0.36, 0, Math.PI * 2);
          ctx.fill();
        }

        if (!this.sprites.drawFrame(ctx, 'centipede_parts', frame, 3, sz, sz, s.flash)) {
          ctx.fillStyle = i === 0 ? '#6eff42' : '#4a4e4c';
          ctx.beginPath();
          ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  SB.CentipedeBoss = {
    CentipedeBoss
  };
})(window.Skybirds = window.Skybirds || {});
