(function (SB) {
  'use strict';

  const { clamp, lerp } = SB.Noise;

  function quadBezier(p0, p1, p2, t) {
    const u = 1 - t;
    return {
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y
    };
  }

  function quadBezierTangent(p0, p1, p2, t) {
    return {
      x: 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
      y: 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y)
    };
  }

  /**
   * Manages waves of compact Kamikaze Drones:
   * - APPROACH -> PREPARE (locks curved Bézier path + AoE end blast zone!) -> LAUNCH
   * - Explodes immediately on hitting the player OR automatically at end of curve (P2)
   * - Distance-falloff AoE explosion damages ALL entities in radius: player, bosses, & nearby drones!
   */
  class KamikazeManager {
    constructor(sprites, isTouch) {
      this.sprites = sprites;
      this.isTouch = !!isTouch;
      this.active = false;
      this.drones = [];
      this.spawnTimer = 0.4;
      this.spawnInterval = isTouch ? 2.4 : 2.0;
      this.maxActive = isTouch ? 3 : 4;
      this.explodedCount = 0;
      this.nextId = 1;
      this.time = 0;
      this.blastRadius = 142;
      this.coreRadius = 42;
    }

    setActive(on) {
      this.active = !!on;
      if (!this.active) {
        this.drones.length = 0;
      } else {
        this.spawnTimer = 0.25;
      }
    }

    reset() {
      this.drones.length = 0;
      this.explodedCount = 0;
      this.spawnTimer = 0.25;
    }

    spawnInitialPair(aircraft, camX, camY, viewW, viewH, zoom) {
      this.drones.length = 0;
      this.explodedCount = 0;
      this.spawnDrone(aircraft, camX, camY, viewW, viewH, zoom, -0.55);
      this.spawnDrone(aircraft, camX, camY, viewW, viewH, zoom, 0.55);
      this.spawnTimer = this.spawnInterval;
    }

    spawnDrone(aircraft, camX, camY, viewW, viewH, zoom, angleOffset) {
      const halfW = viewW / (2 * zoom);
      const halfH = viewH / (2 * zoom);
      const baseAngle = aircraft.angle + (typeof angleOffset === 'number'
        ? angleOffset
        : (Math.random() * 2 - 1) * 1.45);
      const enterDist = Math.hypot(halfW, halfH) * 0.72 + 120;
      const sx = camX + Math.cos(baseAngle) * enterDist;
      const sy = camY + Math.sin(baseAngle) * enterDist;

      // Ambush hover point comfortably visible inside the screen
      const ambushDist = 270 + Math.random() * 90;
      const ax = aircraft.x + Math.cos(baseAngle) * ambushDist;
      const ay = aircraft.y + Math.sin(baseAngle) * ambushDist;

      this.drones.push({
        id: this.nextId++,
        x: sx,
        y: sy,
        angle: Math.atan2(aircraft.y - sy, aircraft.x - sx),
        ambushX: ax,
        ambushY: ay,
        hp: 55,
        maxHp: 55,
        radius: 16,
        drawSize: 56,
        flash: 0,
        state: 'APPROACH', // 'APPROACH' | 'PREPARE' | 'LAUNCH'
        timer: 0,
        prepDuration: 0.92,
        launchT: 0,
        launchDuration: 0.92,
        p0: { x: sx, y: sy },
        p1: { x: ax, y: ay },
        p2: { x: aircraft.x, y: aircraft.y },
        detonating: false
      });
    }

    _buildCurve(drone, player) {
      const p0 = { x: drone.x, y: drone.y };
      const dx = player.x - p0.x;
      const dy = player.y - p0.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const perpX = -uy;
      const perpY = ux;

      // End point extends past player's current position so dodging still leaves a dangerous end blast
      const endDist = clamp(dist + 145 + Math.random() * 55, 360, 560);
      const p2 = {
        x: p0.x + ux * endDist,
        y: p0.y + uy * endDist
      };

      // Choose curve side & pick control point P1 so the curve sweeps nicely THROUGH the player!
      // At t = 0.5, B(0.5) = 0.25*p0 + 0.5*p1 + 0.25*p2 -> for a pronounced arc passing near player:
      const curveSign = Math.random() < 0.5 ? -1 : 1;
      const arcAmt = (135 + Math.random() * 70) * curveSign;
      const midX = (p0.x + p2.x) * 0.5;
      const midY = (p0.y + p2.y) * 0.5;
      const p1 = {
        x: midX + perpX * arcAmt,
        y: midY + perpY * arcAmt
      };

      // Slightly bias p2 opposite p1 so the curve crosses near the player's path
      p2.x -= perpX * arcAmt * 0.36;
      p2.y -= perpY * arcAmt * 0.36;

      drone.p0 = p0;
      drone.p1 = p1;
      drone.p2 = p2;
    }

    getClosestPoint(px, py) {
      if (this.drones.length === 0) return null;
      let best = null;
      let bestD2 = Infinity;
      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i];
        if (d.hp <= 0) continue;
        const dx = d.x - px;
        const dy = d.y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = d;
        }
      }
      return best;
    }

    checkBulletHit(bx, by, br, dmg, aircraft, bosses, combat, audio) {
      for (let i = this.drones.length - 1; i >= 0; i--) {
        const d = this.drones[i];
        if (d.hp <= 0) continue;
        const dx = bx - d.x;
        const dy = by - d.y;
        const hitR = d.radius + br + 3;
        if (dx * dx + dy * dy <= hitR * hitR) {
          d.hp -= dmg;
          d.flash = 0.85;
          if (combat) combat.spawnSparks(bx, by, 4, '#ffd27a', 60, 170);
          if (audio) audio.playArmorHit();
          if (d.hp <= 0) {
            this.detonateDrone(i, aircraft, bosses, combat, audio, 'ABATIDO!');
          }
          return true;
        }
      }
      return false;
    }

    /**
     * AoE detonation with smooth distance falloff:
     * 100% damage inside coreRadius, falling smoothly to 24% at outer blastRadius.
     * Damages ALL nearby entities: Player, Bosses, and other Kamikaze Drones!
     */
    detonateDrone(index, aircraft, bosses, combat, audio, reason) {
      const drone = this.drones[index];
      if (!drone || drone.detonating) return;
      drone.detonating = true;
      const ex = drone.x;
      const ey = drone.y;
      this.drones.splice(index, 1);
      this.explodedCount++;

      const R = this.blastRadius;
      const rCore = this.coreRadius;

      const falloff = (dist) => {
        if (dist > R) return 0;
        if (dist <= rCore) return 1.0;
        return clamp(1.0 - ((dist - rCore) / (R - rCore)) * 0.76, 0.24, 1.0);
      };

      // Rich layered AoE explosion VFX
      if (combat) {
        combat.spawnExplosion(ex, ey, 1.15);
        // Outer exact blast radius shockwave ring
        combat.vfx.push({
          kind: 'ring',
          x: ex,
          y: ey,
          r0: 14,
          r1: R,
          color: '#ff8a36',
          life: 0,
          maxLife: 0.48
        });
        // Inner high-damage epicenter flash ring
        combat.vfx.push({
          kind: 'ring',
          x: ex,
          y: ey,
          r0: 8,
          r1: rCore * 1.45,
          color: '#fff2b0',
          life: 0,
          maxLife: 0.28
        });
        combat.addShake(9.5, 0.3);
      }
      if (audio) audio.playKamikazeBoom();

      // 1. Damage Player if inside AoE radius
      if (aircraft && aircraft.hp > 0) {
        const pdx = aircraft.x - ex;
        const pdy = aircraft.y - ey;
        const pDist = Math.hypot(pdx, pdy);
        const f = falloff(Math.max(0, pDist - aircraft.hitboxRadius * 0.5));
        if (f > 0) {
          const dmg = Math.max(6, Math.round(32 * f));
          const label = reason === 'DIRETO' || f >= 0.85
            ? 'BOOM! -' + dmg
            : 'ÁREA -' + dmg;
          const dealt = aircraft.takeDamage(dmg, ex, ey, combat, audio, label);
          if (dealt) {
            const nd = pDist || 1;
            aircraft.applyKnockback((pdx / nd) * (200 + 220 * f), (pdy / nd) * (200 + 220 * f));
          }
        }
      }

      // 2. Damage Bosses if inside AoE radius (allows awesome tactical luring!)
      if (Array.isArray(bosses)) {
        for (let i = 0; i < bosses.length; i++) {
          const b = bosses[i];
          if (!b || !b.active || b.defeated || b.hp <= 0) continue;
          const pt = b.getClosestPoint ? b.getClosestPoint(ex, ey) : { x: b.x, y: b.y };
          const bDist = Math.hypot(pt.x - ex, pt.y - ey);
          const adjDist = Math.max(0, bDist - (b.radius || 32) * 0.8);
          const f = falloff(adjDist);
          if (f > 0) {
            const dmg = Math.round(135 * f);
            b.hp = Math.max(0, b.hp - dmg);
            if (b.flashAlpha !== undefined) b.flashAlpha = 0.85;
            if (b.segments && b.segments.length > 0) {
              for (let s = 0; s < b.segments.length; s++) {
                if (Math.hypot(b.segments[s].x - ex, b.segments[s].y - ey) <= R + b.segments[s].radius) {
                  b.segments[s].flash = 0.9;
                }
              }
            }
            if (combat) {
              combat.spawnFloatText(pt.x, pt.y - 26, '-' + dmg + ' ÁREA!', '#ffd966', 1.15);
            }
            if (b.hp <= 0 && b._beginDeath) {
              b._beginDeath(combat, audio);
            } else if (b.hp <= 0 && !b.defeated) {
              b.defeated = true;
              b.deathTimer = 1.6;
              if (combat) combat.spawnExplosion(b.x, b.y, 1.5);
            }
          }
        }
      }

      // 3. Chain-reaction damage to OTHER Kamikaze Drones inside AoE radius!
      const chainList = [];
      for (let i = 0; i < this.drones.length; i++) {
        const other = this.drones[i];
        if (other.detonating) continue;
        const od = Math.hypot(other.x - ex, other.y - ey);
        const f = falloff(od);
        if (f > 0) {
          other.hp -= Math.round(68 * f);
          other.flash = 0.9;
          if (other.hp <= 0) chainList.push(other.id);
        }
      }
      for (let i = 0; i < chainList.length; i++) {
        const idx = this.drones.findIndex((d) => d.id === chainList[i]);
        if (idx !== -1) {
          this.detonateDrone(idx, aircraft, bosses, combat, audio, 'CADEIA!');
        }
      }
    }

    update(dt, aircraft, bosses, camX, camY, viewW, viewH, zoom, combat, audio) {
      this.time += dt;

      if (this.active && aircraft && aircraft.hp > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && this.drones.length < this.maxActive) {
          this.spawnDrone(aircraft, camX, camY, viewW, viewH, zoom);
          this.spawnTimer = this.spawnInterval + Math.random() * 0.7;
        }
      }

      for (let i = this.drones.length - 1; i >= 0; i--) {
        const d = this.drones[i];
        if (!d) continue;
        d.flash = Math.max(0, d.flash - dt * 6);
        d.timer += dt;

        if (d.state === 'APPROACH') {
          const dx = d.ambushX - d.x;
          const dy = d.ambushY - d.y;
          const dist = Math.hypot(dx, dy);
          const sp = 290;
          if (dist < 28 || d.timer > 1.15) {
            d.state = 'PREPARE';
            d.timer = 0;
            this._buildCurve(d, aircraft);
            if (audio) audio.playDroneArm();
          } else {
            d.x += (dx / dist) * sp * dt;
            d.y += (dy / dist) * sp * dt;
            d.angle = Math.atan2(dy, dx);
          }
        } else if (d.state === 'PREPARE') {
          // Hover while glowing red-orange and vibrating with tension before launch
          const startTan = quadBezierTangent(d.p0, d.p1, d.p2, 0.02);
          d.angle = Math.atan2(startTan.y, startTan.x);
          if (d.timer >= d.prepDuration) {
            d.state = 'LAUNCH';
            d.timer = 0;
            d.launchT = 0;
            if (audio) audio.playDroneLaunch();
          }
        } else if (d.state === 'LAUNCH') {
          d.launchT += dt / d.launchDuration;
          // Smooth ease-in-out rocket acceleration
          const t = clamp(d.launchT * d.launchT * 0.45 + d.launchT * 0.55, 0, 1);
          const pos = quadBezier(d.p0, d.p1, d.p2, t);
          const tan = quadBezierTangent(d.p0, d.p1, d.p2, t);
          d.x = pos.x;
          d.y = pos.y;
          d.angle = Math.atan2(tan.y, tan.x);

          // Rocket exhaust smoke & sparks
          if (combat && Math.random() < 0.8) {
            combat.spawnSmoke(
              d.x - Math.cos(d.angle) * 24,
              d.y - Math.sin(d.angle) * 24,
              -Math.cos(d.angle) * 40,
              -Math.sin(d.angle) * 40,
              6 + Math.random() * 4,
              0.32
            );
          }

          // Direct hit check mid-flight!
          if (aircraft && aircraft.hp > 0) {
            const pdx = aircraft.x - d.x;
            const pdy = aircraft.y - d.y;
            const hitR = d.radius + aircraft.hitboxRadius + 4;
            if (pdx * pdx + pdy * pdy <= hitR * hitR) {
              this.detonateDrone(i, aircraft, bosses, combat, audio, 'DIRETO');
              continue;
            }
          }

          // Reached end of curved trajectory -> explode automatically with AoE!
          if (d.launchT >= 1.0) {
            this.detonateDrone(i, aircraft, bosses, combat, audio, 'FIM');
            continue;
          }
        }
      }
    }

    drawTelegraphs(ctx) {
      if (this.drones.length === 0) return;
      ctx.save();
      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i];
        if (d.state !== 'PREPARE' && d.state !== 'LAUNCH') continue;

        const isLaunch = d.state === 'LAUNCH';
        const progress = d.state === 'PREPARE' ? clamp(d.timer / d.prepDuration, 0, 1) : 1;
        const pulse = 0.55 + 0.35 * Math.sin(this.time * (isLaunch ? 24 : 16) + d.id);

        // Curved dashed Bézier flight path
        ctx.strokeStyle = isLaunch
          ? 'rgba(255, 118, 48, 0.72)'
          : 'rgba(255, 92, 42, ' + (0.35 + progress * 0.45).toFixed(3) + ')';
        ctx.lineWidth = isLaunch ? 3.8 : 2.8;
        ctx.setLineDash([10, 8]);
        ctx.lineDashOffset = -this.time * 130;
        ctx.beginPath();
        ctx.moveTo(d.p0.x, d.p0.y);
        ctx.quadraticCurveTo(d.p1.x, d.p1.y, d.p2.x, d.p2.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // AoE detonation target zone at end of curve (P2)
        const endR = this.blastRadius;
        const fillAlpha = (isLaunch ? 0.16 : 0.08 + progress * 0.10) * pulse;
        ctx.fillStyle = 'rgba(255, 68, 32, ' + fillAlpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(d.p2.x, d.p2.y, endR, 0, Math.PI * 2);
        ctx.fill();

        // Outer blast radius dashed rim
        ctx.strokeStyle = 'rgba(255, 168, 68, ' + (0.45 + pulse * 0.35).toFixed(3) + ')';
        ctx.lineWidth = 2;
        ctx.setLineDash([9, 7]);
        ctx.beginPath();
        ctx.arc(d.p2.x, d.p2.y, endR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Inner epicenter ring (max damage zone!)
        ctx.fillStyle = 'rgba(255, 96, 36, ' + (fillAlpha * 1.4).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(d.p2.x, d.p2.y, this.coreRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 232, 138, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    }

    draw(ctx) {
      if (this.drones.length === 0) return;

      this.drawTelegraphs(ctx);

      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i];
        const frame = d.state === 'APPROACH' ? 0 : 1;
        const vibX = d.state === 'PREPARE' ? (Math.random() - 0.5) * 3.5 : 0;
        const vibY = d.state === 'PREPARE' ? (Math.random() - 0.5) * 3.5 : 0;

        // Ground shadow
        ctx.save();
        ctx.translate(d.x + 22, d.y + 26);
        ctx.rotate(d.angle + Math.PI * 0.5);
        this.sprites.drawShadow(ctx, 'kamikaze_drone', frame, 2, d.drawSize * 0.88, d.drawSize * 0.88, 0.28);
        ctx.restore();

        // Drone PNG sprite
        ctx.save();
        ctx.translate(d.x + vibX, d.y + vibY);
        ctx.rotate(d.angle + Math.PI * 0.5);
        if (d.state !== 'APPROACH') {
          ctx.fillStyle = 'rgba(255, 118, 42, 0.28)';
          ctx.beginPath();
          ctx.arc(0, 6, 22, 0, Math.PI * 2);
          ctx.fill();
        }
        if (!this.sprites.drawFrame(ctx, 'kamikaze_drone', frame, 2, d.drawSize, d.drawSize, d.flash)) {
          ctx.fillStyle = '#d9483a';
          ctx.beginPath();
          ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Tiny crisp HP bar when damaged
        if (d.hp < d.maxHp && d.hp > 0) {
          const bw = 32;
          const pct = clamp(d.hp / d.maxHp, 0, 1);
          ctx.fillStyle = 'rgba(10, 12, 16, 0.85)';
          ctx.fillRect(d.x - bw * 0.5, d.y - 34, bw, 4);
          ctx.fillStyle = '#ff6a38';
          ctx.fillRect(d.x - bw * 0.5, d.y - 34, bw * pct, 4);
        }
      }
    }
  }

  SB.Kamikaze = {
    KamikazeManager
  };
})(window.Skybirds = window.Skybirds || {});
