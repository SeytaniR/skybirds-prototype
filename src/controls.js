(function (SB) {
  'use strict';

  /**
   * Unified Mobile-First + Desktop input manager.
   * - Touch: floating virtual thumbstick on left 65% of canvas
   * - Keyboard: WASD / Arrows (360° directional flight), Shift/Space for Boost
   * - Mouse Follow (optional toggle): bank smoothly toward cursor
   */
  class Controls {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.callbacks = callbacks || {};

      this.keys = new Set();
      this.steerMode = 'keys'; // 'keys' (WASD / Touch) or 'mouse' (Follow cursor)
      this.mouseX = window.innerWidth * 0.5;
      this.mouseY = window.innerHeight * 0.5;
      this.mouseInside = false;

      // Floating touch thumbstick
      this.stick = {
        active: false,
        id: null,
        originX: 0,
        originY: 0,
        curX: 0,
        curY: 0,
        maxR: 54
      };

      this.touchBoost = false;
      this.hasInteracted = false;

      this._bind();
    }

    _markInteracted() {
      if (!this.hasInteracted) {
        this.hasInteracted = true;
        if (this.callbacks.onFirstInput) this.callbacks.onFirstInput();
      }
    }

    _bind() {
      window.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase();
        if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
          e.preventDefault();
        }
        this.keys.add(k);
        if (k === 'w' || k === 'a' || k === 's' || k === 'd' || k.startsWith('arrow') || k === ' ') {
          this._markInteracted();
        }
        if (k === 'h' && this.callbacks.onToggleHud) {
          this.callbacks.onToggleHud();
        }
        if (k === 'm' && this.callbacks.onToggleAudio) {
          this.callbacks.onToggleAudio();
        }
        if (k === 'r' && this.callbacks.onNewSeed) {
          this.callbacks.onNewSeed();
        }
      });

      window.addEventListener('keyup', (e) => {
        this.keys.delete(e.key.toLowerCase());
      });

      window.addEventListener('blur', () => {
        this.keys.clear();
        this.touchBoost = false;
        this.stick.active = false;
        this.stick.id = null;
      });

      // Mouse follow & wheel zoom
      this.canvas.addEventListener('mousemove', (e) => {
        this.mouseX = e.clientX;
        this.mouseY = e.clientY;
        this.mouseInside = true;
        if (this.steerMode === 'mouse') this._markInteracted();
      });

      this.canvas.addEventListener('mouseleave', () => {
        this.mouseInside = false;
      });

      this.canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (this.callbacks.onWheelZoom) {
          this.callbacks.onWheelZoom(e.deltaY > 0 ? -0.1 : 0.1);
        }
      }, { passive: false });

      // Touch controls: floating thumbstick on canvas
      this.canvas.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this._markInteracted();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (!this.stick.active) {
            this.stick.active = true;
            this.stick.id = t.identifier;
            this.stick.originX = t.clientX;
            this.stick.originY = t.clientY;
            this.stick.curX = t.clientX;
            this.stick.curY = t.clientY;
          }
        }
      }, { passive: false });

      this.canvas.addEventListener('touchmove', (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (this.stick.active && t.identifier === this.stick.id) {
            const dx = t.clientX - this.stick.originX;
            const dy = t.clientY - this.stick.originY;
            const dist = Math.hypot(dx, dy);
            if (dist > this.stick.maxR) {
              const s = this.stick.maxR / dist;
              this.stick.curX = this.stick.originX + dx * s;
              this.stick.curY = this.stick.originY + dy * s;
            } else {
              this.stick.curX = t.clientX;
              this.stick.curY = t.clientY;
            }
          }
        }
      }, { passive: false });

      const endTouch = (e) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (this.stick.active && t.identifier === this.stick.id) {
            this.stick.active = false;
            this.stick.id = null;
          }
        }
      };
      this.canvas.addEventListener('touchend', endTouch, { passive: false });
      this.canvas.addEventListener('touchcancel', endTouch, { passive: false });
    }

    setTouchBoost(active) {
      this.touchBoost = !!active;
      if (active) this._markInteracted();
    }

    toggleSteerMode() {
      this.steerMode = this.steerMode === 'keys' ? 'mouse' : 'keys';
      return this.steerMode;
    }

    /**
     * Returns normalized flight intent for the aircraft.
     */
    getInput(viewW, viewH, planeScreenX, planeScreenY) {
      let dirX = 0;
      let dirY = 0;
      let hasTargetDir = false;
      let magnitude = 1.0;

      // 1. Touch floating thumbstick takes priority when active
      if (this.stick.active) {
        const dx = this.stick.curX - this.stick.originX;
        const dy = this.stick.curY - this.stick.originY;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          dirX = dx / dist;
          dirY = dy / dist;
          hasTargetDir = true;
          magnitude = Math.min(1, dist / this.stick.maxR);
        }
      }

      // 2. Keyboard WASD / Arrow keys (directional 360° steering)
      if (!hasTargetDir) {
        let kx = 0;
        let ky = 0;
        if (this.keys.has('w') || this.keys.has('arrowup')) ky -= 1;
        if (this.keys.has('s') || this.keys.has('arrowdown')) ky += 1;
        if (this.keys.has('a') || this.keys.has('arrowleft')) kx -= 1;
        if (this.keys.has('d') || this.keys.has('arrowright')) kx += 1;
        if (kx !== 0 || ky !== 0) {
          const len = Math.hypot(kx, ky);
          dirX = kx / len;
          dirY = ky / len;
          hasTargetDir = true;
          magnitude = 1.0;
        }
      }

      // 3. Optional Mouse Follow steering
      if (!hasTargetDir && this.steerMode === 'mouse' && this.mouseInside) {
        const refX = typeof planeScreenX === 'number' ? planeScreenX : viewW * 0.5;
        const refY = typeof planeScreenY === 'number' ? planeScreenY : viewH * 0.5;
        const dx = this.mouseX - refX;
        const dy = this.mouseY - refY;
        const dist = Math.hypot(dx, dy);
        if (dist > 18) {
          dirX = dx / dist;
          dirY = dy / dist;
          hasTargetDir = true;
          magnitude = Math.min(1, (dist - 18) / 140);
        }
      }

      const boost = this.touchBoost || this.keys.has('shift') || this.keys.has(' ');

      return {
        hasTargetDir,
        dirX,
        dirY,
        magnitude,
        turnAxis: 0,
        boost
      };
    }

    /**
     * Draw dieselpunk brass virtual thumbstick on canvas when touching.
     */
    drawThumbstick(ctx) {
      if (!this.stick.active) return;
      const { originX, originY, curX, curY, maxR } = this.stick;
      ctx.save();
      // Outer ring
      ctx.fillStyle = 'rgba(20, 28, 36, 0.34)';
      ctx.strokeStyle = 'rgba(224, 184, 102, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(originX, originY, maxR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner brass crosshair
      ctx.strokeStyle = 'rgba(224, 184, 102, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(originX - 10, originY);
      ctx.lineTo(originX + 10, originY);
      ctx.moveTo(originX, originY - 10);
      ctx.lineTo(originX, originY + 10);
      ctx.stroke();

      // Thumb knob
      ctx.fillStyle = 'rgba(240, 198, 112, 0.85)';
      ctx.strokeStyle = '#3c2a14';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(curX, curY, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  SB.Controls = {
    Controls
  };
})(window.Skybirds = window.Skybirds || {});
