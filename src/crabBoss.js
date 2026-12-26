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
   * "Caranguejo de Ferro" — Armored Dieselpunk Tank Boss
   * Features all 3 requested signature mechanics:
   * 1. Slow-rotating top artillery turret with live glowing guided aiming laser trajectory.
   * 2. Propulsion charge & high-speed rocket dash toward the player's position.
   * 3. Dodgeable mechanical grappling hook on an iron chain that reels the player in
   *    and deals heavy collision damage upon slamming into the crab's hull.
   */
  class CrabBoss {
    constructor(sprites) {
      this.sprites = sprites;
      this.name = 'CARANGUEJO DE FERRO';
      this.maxHp = 1200;
      this.hp = this.maxHp;
      this.radius = 54;
      this.drawSize = 188;
      this.turretDrawSize = 104;
      this.active = false;
      this.defeated = false;

      this.x = 0;
      this.y = 0;
      this.hullAngle = Math.PI * 0.5;
      this.turretAngle = Math.PI * 0.5;
      this.turretRecoil = 0;
      this.turretCooldown = 2.1;
      this.turretLockTimer = 0; // > 0 when tightening laser right before firing
      this.turretLockBeeped = false;

      // State machine: 'IDLE' | 'CHARGE_DASH' | 'DASHING' | 'DASH_COOLDOWN'
      //              | 'HOOK_WINDUP' | 'HOOK_FLYING' | 'HOOK_REELING' | 'HOOK_RETRACT'
      this.state = 'IDLE';
      this.stateTimer = 2.0;
      this.abilityTimer = 3.2;
      this.nextAbility = 'HOOK'; // Alternate between Hook & Dash!

      this.dashDirX = 0;
      this.dashDirY = 0;
      this.dashTargetX = 0;
      this.dashTargetY = 0;
      this.dashHitPlayer = false;

      // Grappling hook state
      this.hook = {
        x: 0,
        y: 0,
        angle: 0,
        vx: 0,
        vy: 0,
        maxRange: 470,
        speed: 590,
        retractSpeed: 640,
        reelSpeed: 430,
        radius: 17,
        caught: false
      };

      this.flashAlpha = 0;
      this.smokeTimer = 0;
      this.hoverPhase = 0;
      this.deathTimer = 0;
      this.deathBurstTimer = 0;
      this.vx = 0;
      this.vy = 0;
    }

    spawn(x, y, playerAngle) {
      this.x = x;
      this.y = y;
      this.hp = this.maxHp;
      this.active = true;
      this.defeated = false;
      this.deathTimer = 0;
      this.deathBurstTimer = 0;
      this.hullAngle = (playerAngle || 0) + Math.PI;
      this.turretAngle = this.hullAngle;
      this.turretRecoil = 0;
      this.turretCooldown = 2.0;
      this.turretLockTimer = 0;
      this.turretLockBeeped = false;
      this.state = 'IDLE';
      this.stateTimer = 1.6;
      this.abilityTimer = 3.4;
      this.nextAbility = 'HOOK';
      this.flashAlpha = 0;
      this.hook.caught = false;
      this.hook.x = x;
      this.hook.y = y;
      this.vx = 0;
      this.vy = 0;
    }

    deactivate() {
      this.active = false;
      this.hook.caught = false;
    }

    getStateLabel() {
      switch (this.state) {
        case 'CHARGE_DASH': return { text: 'CARREGANDO PROPULSÃO!', danger: true };
        case 'DASHING': return { text: 'INVESTIDA RÁPIDA!', danger: true };
        case 'DASH_COOLDOWN': return { text: 'RESFRIANDO CALDEIRAS', danger: false };
        case 'HOOK_WINDUP': return { text: 'PREPARANDO GANCHO!', danger: true };
        case 'HOOK_FLYING': return { text: 'GANCHO LANÇADO — DESVIE!', danger: true };
        case 'HOOK_REELING': return { text: 'FISGADO! PUXANDO...', danger: true };
        default:
          return this.turretLockTimer > 0
            ? { text: 'MIRA TRAVADA!', danger: true }
            : { text: 'MIRA TELEGUIADA', danger: false };
      }
    }

    getClosestPoint(px, py) {
      return { x: this.x, y: this.y };
    }

    checkBulletHit(bx, by, br, dmg, combat, audio) {
      if (!this.active || this.defeated) return false;
      const dx = bx - this.x;
      const dy = by - this.y;
      const hitR = this.radius + br;
      if (dx * dx + dy * dy <= hitR * hitR) {
        this.takeDamage(dmg, bx, by, combat, audio);
        return true;
      }
      return false;
    }

    takeDamage(dmg, hitX, hitY, combat, audio) {
      if (!this.active || this.defeated) return;
      this.hp = Math.max(0, this.hp - dmg);
      this.flashAlpha = 0.72;
      combat.spawnSparks(hitX, hitY, 3, '#ffd27a', 55, 160);
      if (audio) audio.playArmorHit();

      // Occasional crisp floating damage number (avoid clutter)
      if (Math.random() < 0.35) {
        combat.spawnFloatText(hitX, hitY - 12, '-' + dmg, '#ffe6a3', 0.9);
      }

      if (this.hp <= 0) {
        this.defeated = true;
        this.state = 'IDLE';
        this.hook.caught = false;
        this.deathTimer = 1.6;
        this.deathBurstTimer = 0;
        combat.addShake(14, 0.7);
        combat.spawnExplosion(this.x, this.y, 1.55);
        if (audio) audio.playExplosion(1.3);
      }
    }

    update(dt, player, combat, audio) {
      if (!this.active) return;

      this.hoverPhase += dt;
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 5.2);
      this.turretRecoil = Math.max(0, this.turretRecoil - dt * 28);

      // Dramatic multi-stage explosion when defeated
      if (this.defeated) {
        this.deathTimer -= dt;
        this.deathBurstTimer -= dt;
        if (this.deathBurstTimer <= 0 && this.deathTimer > 0.15) {
          this.deathBurstTimer = 0.22;
          const ox = (Math.random() - 0.5) * 92;
          const oy = (Math.random() - 0.5) * 92;
          combat.spawnExplosion(this.x + ox, this.y + oy, 0.85 + Math.random() * 0.4);
          combat.addShake(9, 0.25);
          if (audio) audio.playExplosion(0.8);
        }
        if (this.deathTimer <= 0) {
          this.active = false;
          player.hooked = false;
        }
        return;
      }

      const dx = player.x - this.x;
      const dy = player.y - this.y;
      const dist = Math.hypot(dx, dy) || 1;
      const angleToPlayer = Math.atan2(dy, dx);

      // Low-HP damage smoke puffs
      if (this.hp < this.maxHp * 0.42) {
        this.smokeTimer += dt;
        if (this.smokeTimer > 0.11) {
          this.smokeTimer = 0;
          combat.spawnSmoke(
            this.x + (Math.random() - 0.5) * 56,
            this.y + (Math.random() - 0.5) * 56,
            (Math.random() - 0.5) * 28,
            -25 - Math.random() * 20,
            10 + Math.random() * 6,
            0.78
          );
        }
      }

      // -------------------------------------------------------------
      // 1. Slow-rotating top artillery cannon + guided laser trajectory
      // -------------------------------------------------------------
      const turretSpeed = this.state === 'DASHING' ? 0.22 : (this.turretLockTimer > 0 ? 0.28 : 0.62);
      const tDiff = angleDiff(this.turretAngle, angleToPlayer);
      const maxTStep = turretSpeed * dt;
      this.turretAngle += clamp(tDiff, -maxTStep, maxTStep);

      if (this.state !== 'HOOK_REELING' && this.state !== 'CHARGE_DASH' && this.state !== 'DASHING') {
        this.turretCooldown -= dt;
        if (this.turretCooldown <= 0.72 && this.turretCooldown > 0 && Math.abs(tDiff) < 0.48 && dist < 820) {
          this.turretLockTimer = this.turretCooldown;
          if (!this.turretLockBeeped) {
            this.turretLockBeeped = true;
            if (audio) audio.playTurretLock();
          }
        } else if (this.turretCooldown > 0.72) {
          this.turretLockTimer = 0;
        }

        if (this.turretCooldown <= 0 && dist < 880) {
          this._fireTurret(combat, audio);
          this.turretCooldown = 2.65;
          this.turretLockTimer = 0;
          this.turretLockBeeped = false;
        }
      } else {
        this.turretLockTimer = 0;
        this.turretLockBeeped = false;
      }

      // -------------------------------------------------------------
      // 2. Hull state machine (Idle hover, Rocket Dash, Grappling Hook)
      // -------------------------------------------------------------
      switch (this.state) {
        case 'IDLE': {
          // Slow menacing turn toward player while cruising into engagement distance
          const hDiff = angleDiff(this.hullAngle, angleToPlayer);
          this.hullAngle += clamp(hDiff, -0.75 * dt, 0.75 * dt);

          const idealDist = 330;
          let moveSpd = 0;
          if (dist > idealDist + 55) moveSpd = 108;
          else if (dist > idealDist + 10) moveSpd = 68;
          else if (dist < 190) moveSpd = 32;

          // Keep pressure up if player boosts very far away
          if (dist > 620) moveSpd = 190;

          this.vx = lerp(this.vx, Math.cos(this.hullAngle) * moveSpd, dt * 3.0);
          this.vy = lerp(this.vy, Math.sin(this.hullAngle) * moveSpd, dt * 3.0);
          this.x += this.vx * dt;
          this.y += this.vy * dt;

          this.abilityTimer -= dt;
          if (this.abilityTimer <= 0 && dist < 760) {
            if (this.nextAbility === 'HOOK') {
              this.state = 'HOOK_WINDUP';
              this.stateTimer = 0.58;
              // Light predictive aim so dodging with a bank or boost feels amazing!
              const leadT = clamp(dist / this.hook.speed, 0.1, 0.42);
              const px = player.x + Math.cos(player.angle) * player.speed * leadT * 0.45;
              const py = player.y + Math.sin(player.angle) * player.speed * leadT * 0.45;
              this.hook.angle = Math.atan2(py - this.y, px - this.x);
              this.hullAngle = this.hook.angle;
              this.nextAbility = 'DASH';
              if (audio) audio.playHookWindup();
            } else {
              this.state = 'CHARGE_DASH';
              this.stateTimer = 1.18;
              this.dashTargetX = player.x;
              this.dashTargetY = player.y;
              this.dashDirX = dx / dist;
              this.dashDirY = dy / dist;
              this.dashHitPlayer = false;
              this.nextAbility = 'HOOK';
              if (audio) audio.playDashCharge();
            }
          }
          break;
        }

        case 'CHARGE_DASH': {
          this.stateTimer -= dt;
          // Track player smoothly during the first half of the charge, then lock corridor
          if (this.stateTimer > 0.42) {
            const hDiff = angleDiff(this.hullAngle, angleToPlayer);
            this.hullAngle += clamp(hDiff, -3.2 * dt, 3.2 * dt);
            this.dashDirX = Math.cos(this.hullAngle);
            this.dashDirY = Math.sin(this.hullAngle);
          }
          this.vx = lerp(this.vx, -this.dashDirX * 26, dt * 5);
          this.vy = lerp(this.vy, -this.dashDirY * 26, dt * 5);
          this.x += this.vx * dt;
          this.y += this.vy * dt;

          // Hot amber boiler sparks during charge
          if (Math.random() < 0.65) {
            const rx = this.x - this.dashDirX * 52 + (Math.random() - 0.5) * 44;
            const ry = this.y - this.dashDirY * 52 + (Math.random() - 0.5) * 44;
            combat.spawnSparks(rx, ry, 1, '#ff9c38', 30, 90);
          }

          if (this.stateTimer <= 0) {
            this.state = 'DASHING';
            this.stateTimer = 0.72;
            combat.addShake(5.5, 0.28);
            if (audio) audio.playDashLaunch();
          }
          break;
        }

        case 'DASHING': {
          this.stateTimer -= dt;
          const dashSpeed = 560;
          this.vx = this.dashDirX * dashSpeed;
          this.vy = this.dashDirY * dashSpeed;
          this.x += this.vx * dt;
          this.y += this.vy * dt;

          // Dense rocket trail
          if (Math.random() < 0.85) {
            combat.spawnSmoke(
              this.x - this.dashDirX * 68 + (Math.random() - 0.5) * 24,
              this.y - this.dashDirY * 68 + (Math.random() - 0.5) * 24,
              -this.dashDirX * 60,
              -this.dashDirY * 60,
              9 + Math.random() * 6,
              0.42
            );
          }

          // Ram collision check
          const cDist = Math.hypot(player.x - this.x, player.y - this.y);
          if (!this.dashHitPlayer && cDist < this.radius + player.hitboxRadius + 10) {
            this.dashHitPlayer = true;
            player.takeDamage(26, this.x, this.y, combat, audio, 'INVESTIDA!');
            player.applyKnockback(this.dashDirX * 420, this.dashDirY * 420);
            combat.addShake(11, 0.35);
          }

          if (this.stateTimer <= 0) {
            this.state = 'DASH_COOLDOWN';
            this.stateTimer = 0.95;
          }
          break;
        }

        case 'DASH_COOLDOWN': {
          this.stateTimer -= dt;
          this.vx *= Math.pow(0.08, dt);
          this.vy *= Math.pow(0.08, dt);
          this.x += this.vx * dt;
          this.y += this.vy * dt;

          if (Math.random() < 0.35) {
            combat.spawnSmoke(this.x + (Math.random() - 0.5) * 38, this.y + (Math.random() - 0.5) * 38, 0, -25, 7, 0.5);
          }

          if (this.stateTimer <= 0) {
            this.state = 'IDLE';
            this.abilityTimer = 2.6 + Math.random() * 0.8;
          }
          break;
        }

        case 'HOOK_WINDUP': {
          this.stateTimer -= dt;
          this.vx *= 0.86;
          this.vy *= 0.86;
          this.x += this.vx * dt;
          this.y += this.vy * dt;
          if (this.stateTimer <= 0) {
            this.state = 'HOOK_FLYING';
            this.hook.x = this.x + Math.cos(this.hook.angle) * 58;
            this.hook.y = this.y + Math.sin(this.hook.angle) * 58;
            this.hook.vx = Math.cos(this.hook.angle) * this.hook.speed;
            this.hook.vy = Math.sin(this.hook.angle) * this.hook.speed;
            this.hook.caught = false;
            if (audio) audio.playHookLaunch();
          }
          break;
        }

        case 'HOOK_FLYING': {
          this.hook.x += this.hook.vx * dt;
          this.hook.y += this.hook.vy * dt;

          const hDistFromBoss = Math.hypot(this.hook.x - this.x, this.hook.y - this.y);
          const pDistFromHook = Math.hypot(player.x - this.hook.x, player.y - this.hook.y);

          // Catch check (fair dodgeable radius)
          if (player.hp > 0 && player.invulnTimer <= 0 && pDistFromHook < this.hook.radius + player.hitboxRadius + 4) {
            this.hook.caught = true;
            player.hooked = true;
            this.state = 'HOOK_REELING';
            combat.spawnSparks(player.x, player.y, 12, '#ffce5e', 80, 220);
            combat.spawnFloatText(player.x, player.y - 26, 'FISGADO!', '#ff8c42', 1.15);
            combat.addShake(6, 0.2);
            if (audio) audio.playHookLatch();
            break;
          }

          if (hDistFromBoss >= this.hook.maxRange) {
            this.state = 'HOOK_RETRACT';
          }
          break;
        }

        case 'HOOK_REELING': {
          // Pull player straight into the crab's hull!
          const toBossX = this.x - player.x;
          const toBossY = this.y - player.y;
          const pDist = Math.hypot(toBossX, toBossY) || 1;
          const nx = toBossX / pDist;
          const ny = toBossY / pDist;

          player.x += nx * this.hook.reelSpeed * dt;
          player.y += ny * this.hook.reelSpeed * dt;
          this.hook.x = player.x;
          this.hook.y = player.y;
          this.hook.angle = Math.atan2(player.y - this.y, player.x - this.x);
          this.hullAngle = this.hook.angle;

          if (Math.random() < 0.5) {
            combat.spawnSparks(player.x, player.y, 1, '#ffd478', 40, 120);
          }

          // Heavy collision impact!
          if (pDist <= this.radius + player.hitboxRadius + 14) {
            player.hooked = false;
            this.hook.caught = false;
            player.takeDamage(30, this.x, this.y, combat, audio, 'ESMAGADO! -30');
            player.applyKnockback(-nx * 460, -ny * 460);
            combat.spawnExplosion((this.x + player.x) * 0.5, (this.y + player.y) * 0.5, 0.9);
            combat.addShake(14, 0.42);
            if (audio) audio.playCrunchImpact();
            this.state = 'IDLE';
            this.abilityTimer = 2.8;
          }
          break;
        }

        case 'HOOK_RETRACT': {
          const toBossX = this.x - this.hook.x;
          const toBossY = this.y - this.hook.y;
          const hDist = Math.hypot(toBossX, toBossY) || 1;
          if (hDist <= 62) {
            this.state = 'IDLE';
            this.abilityTimer = 2.4 + Math.random() * 0.6;
          } else {
            this.hook.x += (toBossX / hDist) * this.hook.retractSpeed * dt;
            this.hook.y += (toBossY / hDist) * this.hook.retractSpeed * dt;
          }
          break;
        }
      }

      // Passive hull body bump check (prevents flying straight through the tank for free)
      if (player.hp > 0 && this.state !== 'DASHING' && this.state !== 'HOOK_REELING') {
        const bdx = player.x - this.x;
        const bdy = player.y - this.y;
        const bDist = Math.hypot(bdx, bdy) || 1;
        const minSep = this.radius + player.hitboxRadius;
        if (bDist < minSep) {
          const nx = bdx / bDist;
          const ny = bdy / bDist;
          player.x = this.x + nx * minSep;
          player.y = this.y + ny * minSep;
          player.takeDamage(16, this.x, this.y, combat, audio, 'COLISÃO!');
          player.applyKnockback(nx * 290, ny * 290);
        }
      }
    }

    _fireTurret(combat, audio) {
      const muzzleX = this.x + Math.cos(this.turretAngle) * 58;
      const muzzleY = this.y + Math.sin(this.turretAngle) * 58;
      this.turretRecoil = 11;

      // Primary heavy artillery shell right down the guided laser trajectory
      combat.spawnEnemyBullet(muzzleX, muzzleY, this.turretAngle, 420, 20, 9.5, 'shell');

      // 4 flanking bullet-hell crimson orbs (Steambirds fan spread)
      const offsets = [-0.34, -0.17, 0.17, 0.34];
      for (let i = 0; i < offsets.length; i++) {
        combat.spawnEnemyBullet(muzzleX, muzzleY, this.turretAngle + offsets[i], 285, 12, 7.2, 'orb');
      }

      combat.spawnSparks(muzzleX, muzzleY, 8, '#ffd478', 80, 220);
      combat.spawnSmoke(muzzleX, muzzleY, Math.cos(this.turretAngle) * 35, Math.sin(this.turretAngle) * 35, 9, 0.45);
      combat.addShake(4.2, 0.16);
      if (audio) audio.playCannonBoom();
    }

    drawTelegraphs(ctx) {
      if (!this.active || this.defeated) return;
      ctx.save();

      // 1. Continuous guided turret aiming laser trajectory ("mira teleguiada")
      const locked = this.turretLockTimer > 0;
      const beamLen = 580;
      const mx = this.x + Math.cos(this.turretAngle) * 52;
      const my = this.y + Math.sin(this.turretAngle) * 52;
      const ex = mx + Math.cos(this.turretAngle) * beamLen;
      const ey = my + Math.sin(this.turretAngle) * beamLen;

      // Wide soft outer laser glow
      ctx.strokeStyle = locked
        ? 'rgba(255, 58, 36, ' + (0.28 + Math.sin(this.hoverPhase * 34) * 0.14).toFixed(3) + ')'
        : 'rgba(255, 126, 48, 0.14)';
      ctx.lineWidth = locked ? 10 : 6;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      // Crisp dashed trajectory line
      ctx.setLineDash([12, 9]);
      ctx.lineDashOffset = -this.hoverPhase * (locked ? 150 : 65);
      ctx.strokeStyle = locked ? 'rgba(255, 228, 130, 0.92)' : 'rgba(255, 118, 56, 0.56)';
      ctx.lineWidth = locked ? 2.4 : 1.7;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      // Reticle pulse near lock-on
      if (locked) {
        const tx = mx + Math.cos(this.turretAngle) * 260;
        const ty = my + Math.sin(this.turretAngle) * 260;
        ctx.strokeStyle = 'rgba(255, 92, 52, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tx, ty, 12 + Math.sin(this.hoverPhase * 30) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 2. Propulsion Charge dash corridor telegraph
      if (this.state === 'CHARGE_DASH') {
        const len = 410;
        const halfW = this.radius * 0.9;
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.hullAngle);
        const pulse = 0.22 + 0.14 * Math.sin(this.hoverPhase * 28);
        ctx.fillStyle = 'rgba(255, 86, 36, ' + pulse.toFixed(3) + ')';
        ctx.fillRect(20, -halfW, len, halfW * 2);
        ctx.strokeStyle = 'rgba(255, 198, 92, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([14, 10]);
        ctx.strokeRect(20, -halfW, len, halfW * 2);
        ctx.setLineDash([]);
        // Forward chevrons
        ctx.strokeStyle = 'rgba(255, 240, 175, 0.85)';
        ctx.lineWidth = 3;
        for (let k = 0; k < 4; k++) {
          const cx = 80 + k * 85 + ((this.hoverPhase * 160) % 85);
          if (cx > len) continue;
          ctx.beginPath();
          ctx.moveTo(cx - 18, -22);
          ctx.lineTo(cx, 0);
          ctx.lineTo(cx - 18, 22);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 3. Grappling hook sightline windup telegraph
      if (this.state === 'HOOK_WINDUP') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 212, 82, ' + (0.45 + Math.sin(this.hoverPhase * 32) * 0.25).toFixed(3) + ')';
        ctx.lineWidth = 4;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(
          this.x + Math.cos(this.hook.angle) * this.hook.maxRange,
          this.y + Math.sin(this.hook.angle) * this.hook.maxRange
        );
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      ctx.restore();
    }

    drawHook(ctx) {
      if (this.state !== 'HOOK_FLYING' && this.state !== 'HOOK_REELING' && this.state !== 'HOOK_RETRACT') return;

      const ox = this.x + Math.cos(this.hook.angle) * 44;
      const oy = this.y + Math.sin(this.hook.angle) * 44;
      const dx = this.hook.x - ox;
      const dy = this.hook.y - oy;
      const dist = Math.hypot(dx, dy);

      ctx.save();
      // Heavy iron chain links connecting crab hull to grappling hook
      const links = Math.max(2, Math.floor(dist / 16));
      for (let i = 0; i <= links; i++) {
        const t = i / links;
        const lx = ox + dx * t;
        const ly = oy + dy * t;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(this.hook.angle);
        ctx.fillStyle = i % 2 === 0 ? '#3a3c42' : '#8a734c';
        ctx.strokeStyle = '#181412';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.5, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Grappling hook sprite facing outward along chain
      ctx.translate(this.hook.x, this.hook.y);
      ctx.rotate(this.hook.angle + Math.PI * 0.5);
      if (!this.sprites.drawFrame(ctx, 'crab_hook', 0, 1, 46, 46, this.hook.caught ? 0.35 : 0)) {
        ctx.fillStyle = '#d4a652';
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    draw(ctx) {
      if (!this.active) return;

      this.drawTelegraphs(ctx);

      // Select animated hull sprite frame:
      // 0: idle, 1: open pincers (hook), 2: charge, 3: dash
      let frameIdx = 0;
      if (this.state === 'HOOK_WINDUP' || this.state === 'HOOK_FLYING' || this.state === 'HOOK_REELING') {
        frameIdx = 1;
      } else if (this.state === 'CHARGE_DASH') {
        frameIdx = 2;
      } else if (this.state === 'DASHING') {
        frameIdx = 3;
      }

      const bob = Math.sin(this.hoverPhase * 3.2) * 3.5;

      // Ground shadow beneath the giant flying crab tank
      ctx.save();
      ctx.translate(this.x + 34, this.y + 42 + bob);
      ctx.rotate(this.hullAngle + Math.PI * 0.5);
      this.sprites.drawShadow(ctx, 'crab_hull', frameIdx, 4, this.drawSize * 0.96, this.drawSize * 0.96, 0.32);
      ctx.restore();

      // Grappling hook & chain drawn under hull edge/turret
      this.drawHook(ctx);

      // Main armored crab tank hull sprite
      ctx.save();
      ctx.translate(this.x, this.y + bob);
      ctx.rotate(this.hullAngle + Math.PI * 0.5);
      if (!this.sprites.drawFrame(ctx, 'crab_hull', frameIdx, 4, this.drawSize, this.drawSize, this.flashAlpha)) {
        // Fallback while PNG finishes decoding
        ctx.fillStyle = '#4e4c49';
        ctx.beginPath();
        ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Independent slow-rotating top artillery turret sprite (pivots on cupola center!)
      ctx.save();
      ctx.translate(this.x, this.y + bob);
      ctx.rotate(this.turretAngle + Math.PI * 0.5);
      ctx.translate(0, this.turretRecoil); // Kickback recoil when firing!
      if (!this.sprites.drawFrame(ctx, 'crab_turret', 0, 1, this.turretDrawSize, this.turretDrawSize, this.flashAlpha * 0.8)) {
        ctx.fillStyle = '#9c7838';
        ctx.fillRect(-6, -40, 12, 42);
      }
      ctx.restore();
    }
  }

  SB.CrabBoss = {
    CrabBoss
  };
})(window.Skybirds = window.Skybirds || {});
