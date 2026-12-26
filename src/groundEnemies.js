(function (SB) {
  'use strict';

  const { clamp } = SB.Noise;

  /**
   * Ground Enemies System:
   * - Anti-aircraft turrets anchored on solid island terrain (with sea-platform fallback).
   * - Segmented discrete pip health bar (e.g. [ ■ ][ ■ ] -> 2 bombs destroy a turret).
   * - Fly-over auto-bombing: passing over a ground turret automatically drops a gravity-shrinking bomb.
   * - Cinema-3D rising flak shots: climb from ground (z=0) toward aircraft plane (z=1.0).
   *   If the player dodges, shells keep rocketing upward (z=1.08 -> 2.55) over clouds & HUD
   *   with huge perspective zoom + Doppler whoosh SFX!
   */
  class GroundEnemyManager {
    constructor(sprites, isTouch) {
      this.sprites = sprites;
      this.isTouch = !!isTouch;
      this.active = false;
      this.turrets = [];
      this.ruins = [];
      this.bombs = [];
      this.flakShells = [];
      this.maxActive = isTouch ? 3 : 4;
      this.destroyedCount = 0;
      this.spawnTimer = 0;
      this.nextId = 1;
      this.time = 0;
      this.lensFlashAlpha = 0;
    }

    setActive(on) {
      this.active = !!on;
      if (!this.active) {
        this.turrets.length = 0;
        this.ruins.length = 0;
        this.bombs.length = 0;
        this.flakShells.length = 0;
        this.lensFlashAlpha = 0;
      } else {
        this.spawnTimer = 0.4;
      }
    }

    reset() {
      this.turrets.length = 0;
      this.ruins.length = 0;
      this.bombs.length = 0;
      this.flakShells.length = 0;
      this.destroyedCount = 0;
      this.spawnTimer = 0.4;
      this.lensFlashAlpha = 0;
    }

    spawnInitialCluster(aircraft, world) {
      this.turrets.length = 0;
      this.ruins.length = 0;
      this.bombs.length = 0;
      this.flakShells.length = 0;
      this.destroyedCount = 0;
      this.lensFlashAlpha = 0;

      // Spawn initial AA turrets ahead & nearby so player spots them right away!
      const target = this.maxActive;
      for (let i = 0; i < target; i++) {
        this._spawnTurretOnLand(aircraft, world, i === 0 ? 220 : 320);
      }
      this.spawnTimer = 1.6;
    }

    _tooCloseToExisting(wx, wy, minDist) {
      const m2 = minDist * minDist;
      for (let i = 0; i < this.turrets.length; i++) {
        const dx = this.turrets[i].x - wx;
        const dy = this.turrets[i].y - wy;
        if (dx * dx + dy * dy < m2) return true;
      }
      for (let i = 0; i < this.ruins.length; i++) {
        const dx = this.ruins[i].x - wx;
        const dy = this.ruins[i].y - wy;
        if (dx * dx + dy * dy < m2 * 0.65) return true;
      }
      return false;
    }

    _spawnTurretOnLand(aircraft, world, startRadius) {
      const rings = [startRadius || 260, 340, 440, 560, 700, 860];
      const baseAngle = aircraft.angle;
      let chosenX = null;
      let chosenY = null;
      let isSeaPlatform = false;

      // Prefer solid island ground in the forward hemisphere first
      for (let rIdx = 0; rIdx < rings.length && chosenX === null; rIdx++) {
        const rad = rings[rIdx];
        const steps = 16;
        for (let s = 0; s < steps; s++) {
          // Alternate outward from forward heading so enemies appear ahead of flight path
          const offset = (s % 2 === 0 ? 1 : -1) * Math.ceil(s / 2) * (Math.PI / 8);
          const ang = baseAngle + offset + (Math.random() - 0.5) * 0.16;
          const wx = aircraft.x + Math.cos(ang) * rad;
          const wy = aircraft.y + Math.sin(ang) * rad;
          if (this._tooCloseToExisting(wx, wy, 230)) continue;

          if (world && world.sample) {
            const sample = world.sample(wx, wy);
            if (sample && sample.elevation > 0.505) {
              chosenX = wx;
              chosenY = wy;
              break;
            }
          }
        }
      }

      // Ocean-heavy seed fallback: mount turret on a fortified floating sea-bunker platform
      if (chosenX === null) {
        const ang = baseAngle + (Math.random() - 0.5) * 1.6;
        const rad = startRadius || 320;
        chosenX = aircraft.x + Math.cos(ang) * rad;
        chosenY = aircraft.y + Math.sin(ang) * rad;
        if (this._tooCloseToExisting(chosenX, chosenY, 200)) {
          chosenX += Math.cos(ang + 1.1) * 230;
          chosenY += Math.sin(ang + 1.1) * 230;
        }
        isSeaPlatform = true;
      }

      this.turrets.push({
        id: this.nextId++,
        x: chosenX,
        y: chosenY,
        angle: Math.atan2(aircraft.y - chosenY, aircraft.x - chosenX),
        pips: 2,
        maxPips: 2,
        baseSize: 58,
        turretSize: 56,
        bombRadius: 76,
        bombCooldown: 0,
        fireTimer: 1.4 + Math.random() * 1.4,
        aimTimer: 0,
        lockIx: chosenX,
        lockIy: chosenY,
        recoil: 0,
        flash: 0,
        smokeTimer: 0,
        isSeaPlatform
      });
    }

    update(dt, aircraft, world, camX, camY, viewW, viewH, zoom, combat, audio) {
      this.time += dt;
      this.lensFlashAlpha = Math.max(0, this.lensFlashAlpha - dt * 1.8);

      // Update ruins fade-out
      for (let i = this.ruins.length - 1; i >= 0; i--) {
        const r = this.ruins[i];
        r.life += dt;
        r.smokeTimer -= dt;
        if (combat && r.smokeTimer <= 0 && r.life < 9.0 && combat.vfx.length < 180) {
          r.smokeTimer = 0.28 + Math.random() * 0.22;
          combat.spawnSmoke(
            r.x + (Math.random() - 0.5) * 20,
            r.y + (Math.random() - 0.5) * 20,
            (Math.random() - 0.5) * 14,
            -14 - Math.random() * 12,
            7 + Math.random() * 5,
            0.95
          );
        }
        if (r.life >= r.maxLife) {
          this.ruins.splice(i, 1);
        }
      }

      // Despawn far turrets & keep pool active near player
      if (this.active && aircraft) {
        for (let i = this.turrets.length - 1; i >= 0; i--) {
          const t = this.turrets[i];
          if (Math.hypot(t.x - aircraft.x, t.y - aircraft.y) > 1650) {
            this.turrets.splice(i, 1);
          }
        }
        if (this.turrets.length < this.maxActive) {
          this.spawnTimer -= dt;
          if (this.spawnTimer <= 0) {
            this.spawnTimer = 1.65;
            this._spawnTurretOnLand(aircraft, world, 420);
          }
        }
      }

      // Update living ground AA turrets
      const pAlive = aircraft && aircraft.hp > 0;
      for (let i = 0; i < this.turrets.length; i++) {
        const t = this.turrets[i];
        t.recoil = Math.max(0, t.recoil - dt * 4.5);
        t.flash = Math.max(0, t.flash - dt * 5.0);
        t.bombCooldown = Math.max(0, t.bombCooldown - dt);

        // Damaged bunker smoke & embers (1/2 pip)
        if (t.pips < t.maxPips && combat) {
          t.smokeTimer -= dt;
          if (t.smokeTimer <= 0 && combat.vfx.length < 190) {
            t.smokeTimer = 0.16;
            combat.spawnSmoke(t.x + (Math.random() - 0.5) * 16, t.y + (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, -18, 6.5, 0.72);
            if (Math.random() < 0.45) {
              combat.spawnSparks(t.x + (Math.random() - 0.5) * 12, t.y + (Math.random() - 0.5) * 12, 1, '#ff9a38', 25, 65);
            }
          }
        }

        if (!pAlive) continue;

        const dx = aircraft.x - t.x;
        const dy = aircraft.y - t.y;
        const dist = Math.hypot(dx, dy);

        // Smoothly rotate turret barrels toward player
        const targetAng = Math.atan2(dy, dx);
        let diff = (targetAng - t.angle) % (Math.PI * 2);
        if (diff > Math.PI) diff -= Math.PI * 2;
        if (diff < -Math.PI) diff += Math.PI * 2;
        t.angle += clamp(diff * 3.2, -2.1 * dt, 2.1 * dt);

        // Fly-over Auto-Bombing! (Only bombs damage ground turrets)
        if (dist <= t.bombRadius && t.bombCooldown <= 0) {
          t.bombCooldown = 1.35;
          this.bombs.push({
            x0: aircraft.x,
            y0: aircraft.y,
            tx: t.x,
            ty: t.y,
            x: aircraft.x,
            y: aircraft.y,
            targetId: t.id,
            t: 0,
            duration: 0.56,
            rot: aircraft.angle
          });
          if (combat) {
            combat.spawnFloatText(aircraft.x, aircraft.y - 26, 'BOMBA!', '#ffe27a', 0.96);
          }
          if (audio && audio.playBombWhistle) audio.playBombWhistle();
        }

        // Anti-aircraft 3D upward flak firing
        if (dist < 640) {
          if (t.aimTimer > 0) {
            t.aimTimer -= dt;
            if (t.aimTimer <= 0) {
              // Launch 3D flak shell from ground (z=0) through locked intercept (z=1.0) and onward to lens (z=2.55)!
              const mx = t.x + Math.cos(t.angle) * 20;
              const my = t.y + Math.sin(t.angle) * 20;
              this.flakShells.push({
                x0: mx,
                y0: my,
                ix: t.lockIx,
                iy: t.lockIy,
                x: mx,
                y: my,
                z: 0.0,
                vz: 1.24,
                hitChecked: false,
                flybyPlayed: false,
                spin: Math.random() * Math.PI * 2
              });
              t.recoil = 1.0;
              t.fireTimer = this.isTouch ? (3.0 + Math.random() * 1.2) : (2.4 + Math.random() * 1.1);
              if (combat) {
                combat.spawnSparks(mx, my, 6, '#ffd278', 45, 130);
                combat.spawnSmoke(mx, my, Math.cos(t.angle) * 18, Math.sin(t.angle) * 18, 7, 0.45);
              }
              if (audio && audio.playAaFire) audio.playAaFire();
            }
          } else {
            t.fireTimer -= dt;
            if (t.fireTimer <= 0) {
              t.aimTimer = 0.72;
              const lead = 0.34;
              t.lockIx = aircraft.x + Math.cos(aircraft.angle) * aircraft.speed * lead;
              t.lockIy = aircraft.y + Math.sin(aircraft.angle) * aircraft.speed * lead;
            }
          }
        } else {
          t.aimTimer = 0;
        }
      }

      // Update falling bombs (gravity drop from z=1.0 -> z=0.0)
      for (let i = this.bombs.length - 1; i >= 0; i--) {
        const b = this.bombs[i];
        b.t += dt;
        const u = clamp(b.t / b.duration, 0, 1);
        b.x = b.x0 + (b.tx - b.x0) * u;
        b.y = b.y0 + (b.ty - b.y0) * u;

        if (u >= 1) {
          this.bombs.splice(i, 1);
          if (combat) {
            combat.spawnExplosion(b.tx, b.ty, 1.08);
            combat.addShake(6.2, 0.25);
          }
          if (audio && audio.playGroundBoom) audio.playGroundBoom();

          // Apply 1 discrete pip damage to target turret (or closest turret inside blast radius)
          for (let j = this.turrets.length - 1; j >= 0; j--) {
            const t = this.turrets[j];
            if (t.id === b.targetId || Math.hypot(t.x - b.tx, t.y - b.ty) <= 58) {
              t.pips -= 1;
              t.flash = 1.0;
              if (t.pips > 0) {
                if (combat) combat.spawnFloatText(t.x, t.y - 28, '-1 (' + t.pips + '/' + t.maxPips + ')', '#ffd86b', 1.1);
              } else {
                this.turrets.splice(j, 1);
                this.destroyedCount++;
                this.ruins.push({
                  x: t.x,
                  y: t.y,
                  life: 0,
                  maxLife: 18,
                  smokeTimer: 0.1,
                  rot: Math.random() * Math.PI * 2,
                  isSeaPlatform: t.isSeaPlatform
                });
                if (combat) {
                  combat.spawnExplosion(t.x, t.y, 1.5);
                  combat.spawnFloatText(t.x, t.y - 34, 'TORRE DESTRUÍDA!', '#ffbe55', 1.25);
                }
              }
              break;
            }
          }
        }
      }

      // Update 3D rising flak shells (z: 0 ground -> 1.0 aircraft plane -> 2.55 camera lens!)
      for (let i = this.flakShells.length - 1; i >= 0; i--) {
        const s = this.flakShells[i];
        s.z += s.vz * dt;
        if (s.z > 1.0) {
          s.vz += dt * 1.65; // accelerate aggressively toward the viewer's face!
        }
        s.spin += dt * 6.5;
        s.x = s.x0 + (s.ix - s.x0) * s.z;
        s.y = s.y0 + (s.iy - s.y0) * s.z;

        // Check collision at aircraft altitude plane (z ≈ 1.0)
        if (!s.hitChecked && s.z >= 0.90 && s.z <= 1.08) {
          if (pAlive && Math.hypot(s.x - aircraft.x, s.y - aircraft.y) <= aircraft.hitboxRadius + 15) {
            s.hitChecked = true;
            aircraft.takeDamage(18, s.x, s.y, combat, audio, 'ANTIAÉREA!');
            if (combat) combat.spawnExplosion(s.x, s.y, 0.72);
            this.flakShells.splice(i, 1);
            continue;
          }
        }

        // Cinema 3D fly-by sound + subtle lens shake when missed shell zooms toward viewer!
        if (s.z >= 1.42 && !s.flybyPlayed) {
          s.flybyPlayed = true;
          this.lensFlashAlpha = Math.max(this.lensFlashAlpha, 0.28);
          if (combat) combat.addShake(2.4, 0.12);
          if (audio && audio.playAaFlyby) audio.playAaFlyby();
        }

        if (s.z >= 2.55) {
          this.flakShells.splice(i, 1);
        }
      }
    }

    _drawSeaPlatform(ctx, x, y, radius) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(10, 26, 38, 0.35)';
      ctx.beginPath();
      ctx.arc(4, 5, radius + 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#38464f';
      ctx.strokeStyle = '#9e8452';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const px = Math.cos(a) * radius;
        const py = Math.sin(a) * radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Corner hazard floats
      ctx.fillStyle = '#c84a28';
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (radius - 2), Math.sin(a) * (radius - 2), 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawSegmentedPips(ctx, x, y, pips, maxPips) {
      const pipW = 16;
      const pipH = 6.5;
      const gap = 4;
      const totalW = maxPips * pipW + (maxPips - 1) * gap;
      const startX = x - totalW * 0.5;

      // Dark outer backing strip
      ctx.fillStyle = 'rgba(12, 16, 20, 0.88)';
      ctx.strokeStyle = 'rgba(214, 174, 96, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(startX - 3, y - 2.5, totalW + 6, pipH + 5, 4);
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < maxPips; i++) {
        const px = startX + i * (pipW + gap);
        if (i < pips) {
          ctx.fillStyle = '#ff9836';
          ctx.beginPath();
          ctx.roundRect(px, y, pipW, pipH, 2);
          ctx.fill();
          ctx.fillStyle = '#ffe59c';
          ctx.fillRect(px + 1.5, y + 1, pipW - 3, 2);
        } else {
          ctx.fillStyle = 'rgba(26, 30, 36, 0.92)';
          ctx.strokeStyle = 'rgba(120, 102, 72, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(px, y, pipW, pipH, 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    /**
     * World-space ground pass (rendered BELOW cloud shadows & player aircraft!).
     */
    drawGroundPass(ctx, aircraft) {
      if (this.ruins.length === 0 && this.turrets.length === 0 && this.bombs.length === 0 && this.flakShells.length === 0) {
        return;
      }

      // 1. Scorched bunker ruins
      for (let i = 0; i < this.ruins.length; i++) {
        const r = this.ruins[i];
        const fade = r.life > 13 ? clamp(1 - (r.life - 13) / 5, 0, 1) : 1;
        if (r.isSeaPlatform) this._drawSeaPlatform(ctx, r.x, r.y, 33);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(r.x, r.y);
        ctx.rotate(r.rot);
        if (this.sprites && this.sprites.isReady('aa_ruin')) {
          ctx.drawImage(this.sprites.images.aa_ruin, -29, -29, 58, 58);
        } else {
          ctx.fillStyle = '#26211e';
          ctx.beginPath();
          ctx.arc(0, 0, 24, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 2. Living anti-aircraft turrets on the ground
      for (let i = 0; i < this.turrets.length; i++) {
        const t = this.turrets[i];
        const dist = aircraft ? Math.hypot(aircraft.x - t.x, aircraft.y - t.y) : 999;
        const nearDrop = dist < 145;

        if (t.isSeaPlatform) this._drawSeaPlatform(ctx, t.x, t.y, 34);

        // Pulsing amber bomb-drop zone ring around the bunker
        const pulse = 0.5 + 0.5 * Math.sin(this.time * (nearDrop ? 10 : 4));
        ctx.save();
        ctx.strokeStyle = nearDrop
          ? 'rgba(255, 224, 96, ' + (0.58 + pulse * 0.32).toFixed(3) + ')'
          : 'rgba(240, 174, 62, ' + (0.28 + pulse * 0.16).toFixed(3) + ')';
        ctx.lineWidth = nearDrop ? 2.6 : 1.7;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.arc(t.x, t.y, nearDrop ? 62 + pulse * 4 : 56, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Tight ground shadow (glued right below the bunker)
        ctx.save();
        ctx.fillStyle = 'rgba(10, 18, 12, 0.42)';
        ctx.beginPath();
        ctx.arc(t.x + 4, t.y + 5, 29, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Octagonal concrete bunker base
        ctx.save();
        ctx.translate(t.x, t.y);
        if (this.sprites && this.sprites.isReady('aa_base')) {
          ctx.drawImage(this.sprites.images.aa_base, -t.baseSize * 0.5, -t.baseSize * 0.5, t.baseSize, t.baseSize);
        } else {
          ctx.fillStyle = '#5c5a52';
          ctx.beginPath();
          ctx.arc(0, 0, 26, 0, Math.PI * 2);
          ctx.fill();
        }

        // Rotating twin flak cannon turret with recoil
        ctx.save();
        ctx.rotate(t.angle + Math.PI * 0.5);
        const recOff = t.recoil * 6;
        if (this.sprites && this.sprites.isReady('aa_turret')) {
          ctx.drawImage(this.sprites.images.aa_turret, -t.turretSize * 0.5, -t.turretSize * 0.5 + recOff, t.turretSize, t.turretSize);
        } else {
          ctx.fillStyle = '#3a4248';
          ctx.fillRect(-10, -18 + recOff, 20, 32);
        }
        // Charging muzzle glint when aiming upward
        if (t.aimTimer > 0) {
          const ap = 1 - t.aimTimer / 0.72;
          ctx.fillStyle = 'rgba(255, 78, 52, ' + (0.45 + ap * 0.5).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(-5, -24, 3 + ap * 4, 0, Math.PI * 2);
          ctx.arc(5, -24, 3 + ap * 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Bomb hit white flash
        if (t.flash > 0.04) {
          ctx.globalAlpha = t.flash * 0.72;
          ctx.fillStyle = '#fff5d4';
          ctx.beginPath();
          ctx.arc(0, 0, 28, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Discrete segmented pip health bar directly below turret
        this._drawSegmentedPips(ctx, t.x, t.y + 34, t.pips, t.maxPips);
      }

      // 3. Falling aerial bombs (shrinking from aircraft altitude down to ground bunker!)
      for (let i = 0; i < this.bombs.length; i++) {
        const b = this.bombs[i];
        const u = clamp(b.t / b.duration, 0, 1);
        const z = 1 - u * u; // 1.0 = plane altitude -> 0.0 = ground impact
        const shadowX = b.x + 26 * z;
        const shadowY = b.y + 30 * z;

        // Ground impact marker shrinking into target
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 224, 102, ' + (0.4 + u * 0.5).toFixed(3) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.tx, b.ty, 8 + 26 * z, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(10, 14, 12, ' + (0.28 + u * 0.25).toFixed(3) + ')';
        ctx.beginPath();
        ctx.ellipse(shadowX, shadowY, 6 + 6 * z, 4 + 4 * z, 0, 0, Math.PI * 2);
        ctx.fill();

        // Bomb sprite visibly shrinking as it falls away toward the ground!
        const bSize = 14 + 20 * z;
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot + Math.PI * 0.5);
        if (this.sprites && this.sprites.isReady('player_bomb')) {
          ctx.drawImage(this.sprites.images.player_bomb, -bSize * 0.5, -bSize * 0.5, bSize, bSize);
        } else {
          ctx.fillStyle = '#4c5438';
          ctx.beginPath();
          ctx.arc(0, 0, bSize * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 4. Rising anti-aircraft flak shells BELOW/AT aircraft plane (z <= 1.08)
      for (let i = 0; i < this.flakShells.length; i++) {
        const s = this.flakShells[i];
        if (s.z > 1.08) continue;

        // Intercept warning ring at aircraft altitude (shrinks tightly onto hit window z=1.0)
        if (s.z < 1.05) {
          const rem = Math.max(0, 1.0 - s.z);
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 86, 56, ' + (0.35 + (1 - rem) * 0.55).toFixed(3) + ')';
          ctx.lineWidth = 1.6 + (1 - rem) * 1.4;
          ctx.beginPath();
          ctx.arc(s.ix, s.iy, 10 + rem * 28, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Smoke streak trailing back down to the ground turret
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 196, 128, ' + (0.30 + s.z * 0.28).toFixed(3) + ')';
        ctx.lineWidth = 1.4 + s.z * 3.0;
        ctx.beginPath();
        ctx.moveTo(s.x0 + (s.x - s.x0) * Math.max(0, s.z - 0.35), s.y0 + (s.y - s.y0) * Math.max(0, s.z - 0.35));
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        // Growing glowing flak projectile climbing from ground toward aircraft!
        const rad = 3.2 + s.z * 7.2;
        ctx.fillStyle = 'rgba(255, 102, 34, 0.48)';
        ctx.beginPath();
        ctx.arc(s.x, s.y, rad * 1.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#2d1c14';
        ctx.strokeStyle = '#ff9836';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(s.x, s.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fff8c8';
        ctx.beginPath();
        ctx.arc(s.x, s.y, rad * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    /**
     * Cinema-3D Screen-Space Flyby Pass (rendered ABOVE aircraft, clouds & vignette!).
     * Missed flak shells rocket past z=1.08 -> 2.55 swelling huge across the viewport toward the player's eyes!
     */
    drawCameraFlybyPass(ctx, camX, camY, viewW, viewH, zoom) {
      let hasFlyby = false;
      for (let i = 0; i < this.flakShells.length; i++) {
        if (this.flakShells[i].z > 1.08) {
          hasFlyby = true;
          break;
        }
      }
      if (!hasFlyby && this.lensFlashAlpha < 0.01) return;

      const cx = viewW * 0.5;
      const cy = viewH * 0.5;

      // Subtle warm peripheral flash as shell whips past camera glass
      if (this.lensFlashAlpha > 0.01) {
        const maxR = Math.hypot(viewW, viewH) * 0.62;
        const g = ctx.createRadialGradient(cx, cy, maxR * 0.48, cx, cy, maxR);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(255, 134, 48, ' + this.lensFlashAlpha.toFixed(3) + ')');
        ctx.save();
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, viewW, viewH);
        ctx.restore();
      }

      for (let i = 0; i < this.flakShells.length; i++) {
        const s = this.flakShells[i];
        if (s.z <= 1.08) continue;

        const dz = s.z - 1.0;
        const persp = 1.0 / Math.max(0.08, 1.0 - dz * 0.56);
        const wx = (s.x - camX) * zoom;
        const wy = (s.y - camY) * zoom;
        const sx = cx + wx * persp;
        const sy = cy + wy * persp;

        // Ground turret screen origin for perspective speed-trail
        const gx = cx + (s.x0 - camX) * zoom;
        const gy = cy + (s.y0 - camY) * zoom;

        const fade = s.z > 2.05 ? clamp(1 - (s.z - 2.05) / 0.5, 0, 1) : 1.0;
        const r = Math.min(180, 9.5 * persp);

        ctx.save();
        ctx.globalAlpha = fade;

        // Dramatic radial speed streak coming up from the ground bunker
        const trailX = sx + (gx - sx) * 0.36;
        const trailY = sy + (gy - sy) * 0.36;
        ctx.strokeStyle = 'rgba(255, 168, 76, 0.36)';
        ctx.lineWidth = Math.max(4, r * 0.65);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(trailX, trailY);
        ctx.lineTo(sx, sy);
        ctx.stroke();

        // Outer blazing heat bloom
        const grad = ctx.createRadialGradient(sx, sy, r * 0.12, sx, sy, r * 1.9);
        grad.addColorStop(0, 'rgba(255, 250, 205, 0.96)');
        grad.addColorStop(0.28, 'rgba(255, 142, 36, 0.85)');
        grad.addColorStop(0.55, 'rgba(54, 24, 16, 0.58)');
        grad.addColorStop(1, 'rgba(255, 92, 24, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 1.9, 0, Math.PI * 2);
        ctx.fill();

        // Spinning close-up artillery shell body flying right past the lens!
        ctx.translate(sx, sy);
        ctx.rotate(s.spin);
        ctx.fillStyle = '#2c1e16';
        ctx.strokeStyle = '#ffbc48';
        ctx.lineWidth = Math.max(2, r * 0.14);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Blazing white-hot nose cap
        ctx.fillStyle = '#fff9d6';
        ctx.beginPath();
        ctx.arc(r * 0.12, -r * 0.10, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  SB.GroundEnemies = {
    GroundEnemyManager
  };
})(window.Skybirds = window.Skybirds || {});
