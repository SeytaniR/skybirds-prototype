(function (SB) {
  'use strict';

  const { clamp, lerp } = SB.Noise;

  /**
   * Shortest signed angle delta in (-PI, PI].
   */
  function angleDiff(from, to) {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  class Aircraft {
    constructor(x = 0, y = 0) {
      this.x = x;
      this.y = y;
      this.angle = -Math.PI * 0.28; // Scenic NE heading
      this.speed = 185;
      this.cruiseSpeed = 195;
      this.boostSpeed = 375;
      this.minSpeed = 95;

      this.bank = 0; // -1 (left) to +1 (right)
      this.propPhase = 0;
      this.altitude = 1.0; // Visual bobbing multiplier
      this.boostFuel = 1.0; // 0..1 steam pressure
      this.boosting = false;
      this.boostHeat = 0; // 0..1 visual afterburner glow

      // Ribbon contrails (left & right wingtips)
      this.trailL = [];
      this.trailR = [];
      this.maxTrail = 28;

      // Exhaust steam / flame particles
      this.particles = [];

      // Fluttering red aviator scarf Verlet trail (world space)
      this.scarf = [];
      for (let i = 0; i < 8; i++) {
        this.scarf.push({ x: x - i * 4, y: y });
      }
      this.time = 0;
      this.spawnTimer = 0;
    }

    reset(x = 0, y = 0) {
      this.x = x;
      this.y = y;
      this.angle = -Math.PI * 0.28;
      this.bank = 0;
      this.boostFuel = 1.0;
      this.boosting = false;
      this.boostHeat = 0;
      this.trailL.length = 0;
      this.trailR.length = 0;
      this.particles.length = 0;
      for (let i = 0; i < this.scarf.length; i++) {
        this.scarf[i].x = x - i * 4;
        this.scarf[i].y = y;
      }
    }

    update(dt, input) {
      this.time += dt;

      // Determine desired heading / turn rate
      let turnRate = 0;
      const maxTurn = this.boosting ? 2.8 : 3.35;

      if (input.hasTargetDir) {
        const targetAngle = Math.atan2(input.dirY, input.dirX);
        const diff = angleDiff(this.angle, targetAngle);
        turnRate = clamp(diff * 6.0, -maxTurn, maxTurn);
      } else if (input.turnAxis) {
        turnRate = clamp(input.turnAxis, -1, 1) * maxTurn;
      }

      this.angle += turnRate * dt;

      // Visual wing banking follows turn rate smoothly
      const targetBank = clamp(turnRate / maxTurn, -1, 1);
      this.bank = lerp(this.bank, targetBank, Math.min(1, dt * 8.5));

      // Boost / steam pressure management
      const wantBoost = input.boost && (this.boostFuel > 0.05 || (this.boosting && this.boostFuel > 0));
      if (wantBoost) {
        this.boosting = true;
        this.boostFuel = Math.max(0, this.boostFuel - dt * 0.34);
      } else {
        this.boosting = false;
        this.boostFuel = Math.min(1, this.boostFuel + dt * 0.24);
      }
      this.boostHeat = lerp(this.boostHeat, this.boosting ? 1 : 0, Math.min(1, dt * 10));

      // Throttle & speed
      const throttle = input.hasTargetDir ? clamp(0.65 + input.magnitude * 0.45, 0.6, 1.08) : 1.0;
      const targetSpeed = this.boosting
        ? this.boostSpeed
        : Math.max(this.minSpeed, this.cruiseSpeed * throttle);
      this.speed = lerp(this.speed, targetSpeed, Math.min(1, dt * 5.2));

      // Move forward
      const vx = Math.cos(this.angle) * this.speed;
      const vy = Math.sin(this.angle) * this.speed;
      this.x += vx * dt;
      this.y += vy * dt;

      // Gentle altitude float & propeller spin
      this.altitude = 1.0 + Math.sin(this.time * 1.9) * 0.035 + this.boostHeat * 0.06;
      this.propPhase += dt * (this.boosting ? 76 : 48);

      // Wingtip world coordinates (foreshortened when banking)
      const cosA = Math.cos(this.angle);
      const sinA = Math.sin(this.angle);
      const perpX = -sinA;
      const perpY = cosA;
      const bankSpan = 1 - Math.abs(this.bank) * 0.24;
      const tipSpan = 26 * bankSpan;

      const lx = this.x + perpX * -tipSpan - cosA * 1;
      const ly = this.y + perpY * -tipSpan - sinA * 1;
      const rx = this.x + perpX * tipSpan - cosA * 1;
      const ry = this.y + perpY * tipSpan - sinA * 1;

      this.trailL.unshift({ x: lx, y: ly, a: Math.abs(this.bank) * 0.65 + this.boostHeat * 0.5 + 0.14 });
      this.trailR.unshift({ x: rx, y: ry, a: Math.abs(this.bank) * 0.65 + this.boostHeat * 0.5 + 0.14 });
      if (this.trailL.length > this.maxTrail) this.trailL.pop();
      if (this.trailR.length > this.maxTrail) this.trailR.pop();

      // Update fluttering red aviator scarf behind open cockpit
      const neckX = this.x - cosA * 3.5;
      const neckY = this.y - sinA * 3.5;
      this.scarf[0].x = neckX;
      this.scarf[0].y = neckY;

      const segLen = 3.8 + this.boostHeat * 1.1;
      const windFlutter = Math.sin(this.time * (this.boosting ? 26 : 15)) * (1.8 + this.boostHeat * 1.4);
      for (let i = 1; i < this.scarf.length; i++) {
        const prev = this.scarf[i - 1];
        const curr = this.scarf[i];
        // Blow gently backward along aircraft tail + sinusoidal wave
        curr.x -= cosA * (this.speed * 0.24 * dt) - perpX * (windFlutter * i * 0.22 * dt * 6);
        curr.y -= sinA * (this.speed * 0.24 * dt) - perpY * (windFlutter * i * 0.22 * dt * 6);
        const ddx = curr.x - prev.x;
        const ddy = curr.y - prev.y;
        const dist = Math.hypot(ddx, ddy) || 0.001;
        curr.x = prev.x + (ddx / dist) * segLen;
        curr.y = prev.y + (ddy / dist) * segLen;
      }

      // Emit exhaust steam / afterburner sparks
      this.spawnTimer += dt;
      const interval = this.boosting ? 0.018 : 0.055;
      while (this.spawnTimer >= interval) {
        this.spawnTimer -= interval;
        const tailX = this.x - cosA * 22;
        const tailY = this.y - sinA * 22;
        const jitter = (Math.random() - 0.5) * 4;
        if (this.boosting) {
          this.particles.push({
            x: tailX + perpX * jitter,
            y: tailY + perpY * jitter,
            vx: -cosA * (75 + Math.random() * 55) + perpX * (Math.random() - 0.5) * 28,
            vy: -sinA * (75 + Math.random() * 55) + perpY * (Math.random() - 0.5) * 28,
            life: 0,
            maxLife: 0.26 + Math.random() * 0.16,
            size: 4 + Math.random() * 4.5,
            kind: Math.random() < 0.55 ? 'flame' : 'spark'
          });
        } else {
          this.particles.push({
            x: tailX + perpX * (Math.random() < 0.5 ? -5 : 5),
            y: tailY + perpY * (Math.random() < 0.5 ? -5 : 5),
            vx: -cosA * 18 + (Math.random() - 0.5) * 14,
            vy: -sinA * 18 + (Math.random() - 0.5) * 14,
            life: 0,
            maxLife: 0.45 + Math.random() * 0.25,
            size: 2.5 + Math.random() * 2.5,
            kind: 'smoke'
          });
        }
      }

      // Age particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'smoke') {
          p.size += dt * 7.5;
        }
      }
    }

    drawContrails(ctx) {
      this._drawRibbon(ctx, this.trailL);
      this._drawRibbon(ctx, this.trailR);
    }

    _drawRibbon(ctx, pts) {
      if (pts.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < pts.length - 1; i++) {
        const t = 1 - i / pts.length;
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const alpha = p0.a * t * 0.52;
        if (alpha < 0.015) continue;
        ctx.strokeStyle = this.boostHeat > 0.35
          ? 'rgba(255, 244, 210, ' + alpha.toFixed(3) + ')'
          : 'rgba(244, 250, 255, ' + alpha.toFixed(3) + ')';
        ctx.lineWidth = 1.2 + t * (2.6 + this.boostHeat * 1.4);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawParticles(ctx) {
      ctx.save();
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const t = p.life / p.maxLife;
        const inv = 1 - t;
        if (p.kind === 'smoke') {
          ctx.fillStyle = 'rgba(232, 232, 224, ' + (inv * 0.32).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'flame') {
          ctx.fillStyle = t < 0.4
            ? 'rgba(255, 238, 150, ' + (inv * 0.9).toFixed(3) + ')'
            : 'rgba(244, 122, 42, ' + (inv * 0.72).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.45 + inv * 0.7), 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(255, 200, 96, ' + (inv * 0.95).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.38, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    drawShadow(ctx) {
      const bankSpan = 1 - Math.abs(this.bank) * 0.25;
      const offset = 34 * this.altitude;
      ctx.save();
      ctx.translate(this.x + offset, this.y + offset * 1.12);
      ctx.rotate(this.angle);
      ctx.scale(0.86, 0.86 * bankSpan);
      ctx.fillStyle = 'rgba(10, 22, 34, 0.26)';

      // Fuselage shadow
      ctx.beginPath();
      ctx.ellipse(-2, 0, 24, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Main wings shadow
      ctx.beginPath();
      ctx.roundRect(-5, -28, 12, 56, 5);
      ctx.fill();
      // Tail stabilizer shadow
      ctx.beginPath();
      ctx.roundRect(-25, -12, 7, 24, 3);
      ctx.fill();

      ctx.restore();
    }

    drawScarf(ctx) {
      if (this.scarf.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Dark outline for crisp readability
      ctx.strokeStyle = '#68161a';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(this.scarf[0].x, this.scarf[0].y);
      for (let i = 1; i < this.scarf.length; i++) {
        ctx.lineTo(this.scarf[i].x, this.scarf[i].y);
      }
      ctx.stroke();

      // Bright crimson silk ribbon
      ctx.strokeStyle = '#e8413a';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.restore();
    }

    /**
     * Draw multi-part riveted dieselpunk biplane ("Albatroz Mk.I") in world space.
     * Local plane axes: +X is nose (forward), +Y is starboard (right wing).
     */
    draw(ctx) {
      this.drawContrails(ctx);
      this.drawParticles(ctx);
      this.drawShadow(ctx);

      const scale = this.altitude;
      const bankAbs = Math.abs(this.bank);
      const wingScaleY = 1 - bankAbs * 0.26;
      const sunShift = -this.bank * 3.5;

      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);
      ctx.scale(scale, scale);

      // Subtle boost glow halo behind twin exhaust nozzles
      if (this.boostHeat > 0.05) {
        const g = ctx.createRadialGradient(-24, 0, 2, -26, 0, 26);
        g.addColorStop(0, 'rgba(255, 224, 128, ' + (0.68 * this.boostHeat).toFixed(3) + ')');
        g.addColorStop(0.5, 'rgba(244, 118, 38, ' + (0.34 * this.boostHeat).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(244, 118, 38, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(-26, 0, 26, 0, Math.PI * 2);
        ctx.fill();

        // Twin flame cones
        const flen = 12 + this.boostHeat * (14 + Math.sin(this.time * 65) * 4);
        for (const ey of [-5.2, 5.2]) {
          ctx.fillStyle = '#ff922e';
          ctx.beginPath();
          ctx.moveTo(-19, ey - 3.0);
          ctx.lineTo(-19 - flen, ey);
          ctx.lineTo(-19, ey + 3.0);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#fff3b0';
          ctx.beginPath();
          ctx.moveTo(-19, ey - 1.4);
          ctx.lineTo(-19 - flen * 0.62, ey);
          ctx.lineTo(-19, ey + 1.4);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Lower wing (slightly recessed & darker cream canvas)
      ctx.save();
      ctx.scale(1, wingScaleY);
      ctx.fillStyle = '#c8b489';
      ctx.strokeStyle = '#3c2c22';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-8, -22, 10, 44, 4.5);
      ctx.fill();
      ctx.stroke();

      // Tail horizontal stabilizer (cream & crimson trim)
      ctx.fillStyle = '#b9362e';
      ctx.beginPath();
      ctx.roundRect(-24, -12, 7.5, 24, 3.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#efe2c0';
      ctx.fillRect(-23.5, -10.5, 3.2, 21);
      ctx.restore();

      // Brass wing struts connecting lower & upper wings
      ctx.strokeStyle = '#9c7838';
      ctx.lineWidth = 1.6;
      for (const sy of [-16, 16]) {
        const y = sy * wingScaleY;
        ctx.beginPath();
        ctx.moveTo(-4, y);
        ctx.lineTo(3, y);
        ctx.stroke();
      }

      // Twin exhaust pipes (brass cylinders)
      ctx.fillStyle = '#9c763e';
      ctx.strokeStyle = '#38281d';
      ctx.lineWidth = 1;
      for (const ey of [-5.2, 5.2]) {
        ctx.beginPath();
        ctx.roundRect(-20, ey - 2.1, 16, 4.2, 1.5);
        ctx.fill();
        ctx.stroke();
      }

      // Main crimson riveted fuselage
      const fuseGrad = ctx.createLinearGradient(0, -7, 0, 7);
      fuseGrad.addColorStop(0, '#dc4c3f');
      fuseGrad.addColorStop(0.5, '#b63129');
      fuseGrad.addColorStop(1, '#7c1f1c');
      ctx.fillStyle = fuseGrad;
      ctx.strokeStyle = '#341918';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.quadraticCurveTo(18, -7.2, 2, -6.8);
      ctx.lineTo(-14, -4.4);
      ctx.lineTo(-24, -1.6);
      ctx.lineTo(-24, 1.6);
      ctx.lineTo(-14, 4.4);
      ctx.lineTo(2, 6.8);
      ctx.quadraticCurveTo(18, 7.2, 22, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Brass engine cowling band at nose
      ctx.fillStyle = '#dfb05a';
      ctx.strokeStyle = '#4a351c';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(12.5, -5.8, 5.5, 11.6, 2);
      ctx.fill();
      ctx.stroke();

      // Cream nose spinner cone
      ctx.fillStyle = '#d4a149';
      ctx.beginPath();
      ctx.ellipse(21.5, 0, 3.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Upper biplane wing (wider, warm sunlit cream canvas with banking sheen)
      ctx.save();
      ctx.translate(sunShift * 0.15, 0);
      ctx.scale(1, wingScaleY);

      const wingGrad = ctx.createLinearGradient(0, -28, 0, 28);
      wingGrad.addColorStop(0, this.bank < 0 ? '#e3d0a4' : '#fbf2d9');
      wingGrad.addColorStop(0.5, '#f0e0ba');
      wingGrad.addColorStop(1, this.bank > 0 ? '#e3d0a4' : '#d6be8c');
      ctx.fillStyle = wingGrad;
      ctx.strokeStyle = '#3c2c22';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-2.5, -28, 12.2, 56, 5.5);
      ctx.fill();
      ctx.stroke();

      // Canvas rib seams
      ctx.strokeStyle = 'rgba(116, 86, 48, 0.35)';
      ctx.lineWidth = 0.85;
      for (const ry of [-22, -14, -7, 7, 14, 22]) {
        ctx.beginPath();
        ctx.moveTo(-1.5, ry);
        ctx.lineTo(8.5, ry);
        ctx.stroke();
      }

      // Brass center wing section plate with tiny rivets
      ctx.fillStyle = '#cfa04c';
      ctx.fillRect(-2.2, -7.2, 11.6, 14.4);
      ctx.strokeStyle = '#5a3d1c';
      ctx.lineWidth = 1;
      ctx.strokeRect(-2.2, -7.2, 11.6, 14.4);

      // Wing roundel insignias (navy circle + cream star)
      for (const iy of [-18.5, 18.5]) {
        ctx.fillStyle = '#2b4360';
        ctx.beginPath();
        ctx.arc(3.6, iy, 4.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8f0d8';
        ctx.beginPath();
        ctx.arc(3.6, iy, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d9483a';
        ctx.beginPath();
        ctx.arc(3.6, iy, 1.0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Vertical rudder fin (shifts slightly with turn bank)
      ctx.fillStyle = '#dc4c3f';
      ctx.strokeStyle = '#341918';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-25.5, -1.6 + this.bank * 1.4, 9.5, 3.2, 1.4);
      ctx.fill();
      ctx.stroke();

      // Open cockpit recess
      ctx.fillStyle = '#2a1c16';
      ctx.strokeStyle = '#c89a48';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(-6.5, 0, 5.2, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cute bird aviator pilot (leather helmet + brass goggles + beak)
      ctx.fillStyle = '#6f4830';
      ctx.beginPath();
      ctx.arc(-6.0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      // Cream beak peeking forward
      ctx.fillStyle = '#eab64c';
      ctx.beginPath();
      ctx.moveTo(-2.8, -1.0);
      ctx.lineTo(-0.4, 0);
      ctx.lineTo(-2.8, 1.0);
      ctx.closePath();
      ctx.fill();
      // Brass aviator goggles
      ctx.fillStyle = '#b9e3f5';
      ctx.strokeStyle = '#e0b355';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(-4.0, -1.4, 1.1, 0, Math.PI * 2);
      ctx.arc(-4.0, 1.4, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Spinning brass propeller motion-blur disc
      const bladeLen = 15.5 + this.boostHeat * 2.5;
      const pAlpha = 0.34 + 0.16 * Math.sin(this.propPhase);
      ctx.fillStyle = 'rgba(248, 224, 148, ' + pAlpha.toFixed(3) + ')';
      ctx.beginPath();
      ctx.ellipse(23.5, 0, 2.3, bladeLen, 0, 0, Math.PI * 2);
      ctx.fill();

      // Individual spinning blur blade highlight
      const bladeY = Math.sin(this.propPhase) * bladeLen;
      ctx.strokeStyle = 'rgba(255, 246, 200, 0.72)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(23.5, -bladeY);
      ctx.lineTo(23.5, bladeY);
      ctx.stroke();

      ctx.restore();

      // Draw fluttering scarf in world space so it bends naturally during turns
      this.drawScarf(ctx);
    }
  }

  SB.Aircraft = {
    Aircraft
  };
})(window.Skybirds = window.Skybirds || {});
