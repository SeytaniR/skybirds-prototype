(function (SB) {
  'use strict';

  /**
   * Procedural Web Audio synthesizer:
   * - Warm filtered propeller drone & high-altitude wind ambience
   * - Biome discovery chimes
   * - Combat SFX: autocannon, armor hits, turret lock-on, cannon boom,
   *   dash charge whine, rocket dash roar, hook windup/launch/latch, crunch impact, explosions.
   */
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.enabled = false;
      this.ready = false;
      this.master = null;
      this.propOsc = null;
      this.propSub = null;
      this.propFilter = null;
      this.propGain = null;
      this.windGain = null;
      this.windFilter = null;
      this._noiseBuffer = null;
      this._lastHitTime = 0;
      this._lastShootTime = 0;
    }

    init() {
      if (this.ready) return;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        this.master = this.ctx.createGain();
        this.master.gain.value = 0.0;
        this.master.connect(this.ctx.destination);

        // Propeller drone
        this.propFilter = this.ctx.createBiquadFilter();
        this.propFilter.type = 'lowpass';
        this.propFilter.frequency.value = 175;
        this.propFilter.Q.value = 2.0;

        this.propGain = this.ctx.createGain();
        this.propGain.gain.value = 0.14;

        this.propOsc = this.ctx.createOscillator();
        this.propOsc.type = 'sawtooth';
        this.propOsc.frequency.value = 54;

        this.propSub = this.ctx.createOscillator();
        this.propSub.type = 'triangle';
        this.propSub.frequency.value = 27;

        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 11;
        lfoGain.gain.value = 16;
        lfo.connect(lfoGain);
        lfoGain.connect(this.propFilter.frequency);
        lfo.start();

        this.propOsc.connect(this.propFilter);
        this.propSub.connect(this.propFilter);
        this.propFilter.connect(this.propGain);
        this.propGain.connect(this.master);

        this.propOsc.start();
        this.propSub.start();

        // Shared noise buffer for wind & explosions
        const bufferSize = this.ctx.sampleRate * 2;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2 + white * 0.04) * 1.4;
        }
        this._noiseBuffer = buffer;

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;
        noise.loop = true;

        this.windFilter = this.ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.frequency.value = 340;
        this.windFilter.Q.value = 0.9;

        this.windGain = this.ctx.createGain();
        this.windGain.gain.value = 0.08;

        noise.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.master);
        noise.start();

        this.ready = true;
      } catch (err) {
        this.ready = false;
      }
    }

    setEnabled(on) {
      this.enabled = !!on;
      if (this.enabled) {
        this.init();
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      }
      if (this.master && this.ctx) {
        const now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setTargetAtTime(this.enabled ? 0.34 : 0.0, now, 0.1);
      }
    }

    toggle() {
      this.setEnabled(!this.enabled);
      return this.enabled;
    }

    unlock() {
      if (!this.enabled) return;
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    update(speed, boostHeat) {
      if (!this.ready || !this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const norm = Math.max(0, Math.min(1.5, (speed - 95) / 280));
      const baseFreq = 46 + norm * 36 + boostHeat * 18;
      this.propOsc.frequency.setTargetAtTime(baseFreq, now, 0.08);
      this.propSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.08);
      this.propFilter.frequency.setTargetAtTime(160 + norm * 220 + boostHeat * 300, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(280 + norm * 380 + boostHeat * 320, now, 0.1);
    }

    _canPlay() {
      return this.ready && this.enabled && this.ctx && this.ctx.state === 'running';
    }

    _tone(type, f0, f1, dur, vol) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now);
      if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    _noiseBurst(filterType, freq0, freq1, dur, vol) {
      if (!this._canPlay() || !this._noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq0, now);
      if (freq1 !== freq0) filter.frequency.exponentialRampToValueAtTime(Math.max(40, freq1), now + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      src.start(now);
      src.stop(now + dur + 0.03);
    }

    playPlayerShoot() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      if (now - this._lastShootTime < 0.07) return;
      this._lastShootTime = now;
      this._tone('triangle', 520, 180, 0.065, 0.07);
    }

    playArmorHit() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      if (now - this._lastHitTime < 0.06) return;
      this._lastHitTime = now;
      this._tone('square', 920 + Math.random() * 220, 320, 0.04, 0.03);
    }

    playPlayerHit() {
      this._tone('sawtooth', 220, 75, 0.18, 0.22);
      this._noiseBurst('lowpass', 900, 160, 0.18, 0.2);
    }

    playTurretLock() {
      this._tone('sine', 880, 1120, 0.14, 0.11);
      setTimeout(() => this._tone('sine', 1120, 1320, 0.14, 0.1), 160);
    }

    playCannonBoom() {
      this._tone('triangle', 150, 40, 0.34, 0.32);
      this._noiseBurst('lowpass', 720, 120, 0.38, 0.28);
    }

    playDashCharge() {
      this._tone('sawtooth', 110, 420, 0.95, 0.13);
      this._noiseBurst('bandpass', 240, 1100, 0.95, 0.1);
    }

    playDashLaunch() {
      this._tone('sawtooth', 260, 65, 0.45, 0.24);
      this._noiseBurst('lowpass', 1400, 280, 0.55, 0.28);
    }

    playHookWindup() {
      this._tone('square', 380, 640, 0.16, 0.11);
    }

    playHookLaunch() {
      this._noiseBurst('bandpass', 1800, 650, 0.28, 0.22);
      this._tone('sawtooth', 680, 190, 0.22, 0.14);
    }

    playHookLatch() {
      this._tone('square', 280, 160, 0.14, 0.26);
      setTimeout(() => this._tone('square', 660, 520, 0.16, 0.22), 90);
    }

    playCrunchImpact() {
      this._tone('sawtooth', 130, 32, 0.42, 0.36);
      this._noiseBurst('lowpass', 1200, 90, 0.44, 0.36);
    }

    playExplosion(scale = 1.0) {
      const dur = 0.45 * Math.min(1.6, scale);
      this._tone('triangle', 110, 28, dur, 0.3 * Math.min(1.3, scale));
      this._noiseBurst('lowpass', 950, 90, dur + 0.12, 0.32 * Math.min(1.3, scale));
    }

    playThunder() {
      this._noiseBurst('lowpass', 460, 75, 1.35, 0.34);
      this._tone('sawtooth', 72, 26, 0.95, 0.14);
    }

    playGeigerTick() {
      this._tone('square', 2200 + Math.random() * 900, 900, 0.014, 0.032);
    }

    playRadImpact() {
      this._noiseBurst('bandpass', 1800, 320, 0.34, 0.28);
      this._tone('sawtooth', 320, 90, 0.26, 0.2);
    }

    playCentipedeHiss() {
      this._noiseBurst('bandpass', 2400, 1100, 0.42, 0.2);
      this._tone('sawtooth', 520, 210, 0.32, 0.12);
    }

    playVenomSplash() {
      this._noiseBurst('lowpass', 1400, 240, 0.38, 0.3);
      this._tone('sawtooth', 190, 62, 0.3, 0.22);
    }

    playAcidSizzle() {
      this._noiseBurst('highpass', 2600, 1400, 0.14, 0.11);
      this._tone('square', 420, 280, 0.08, 0.05);
    }

    playDroneArm() {
      this._tone('square', 720, 880, 0.08, 0.08);
      setTimeout(() => this._tone('square', 960, 1180, 0.08, 0.09), 150);
    }

    playDroneLaunch() {
      this._tone('sawtooth', 980, 220, 0.42, 0.15);
      this._noiseBurst('bandpass', 1900, 420, 0.44, 0.22);
    }

    playKamikazeBoom() {
      this._tone('triangle', 128, 26, 0.56, 0.4);
      this._noiseBurst('lowpass', 1350, 80, 0.58, 0.38);
    }

    playHeavyCannon() {
      this._tone('triangle', 210, 58, 0.22, 0.22);
      this._noiseBurst('lowpass', 880, 140, 0.22, 0.18);
    }

    playMissileLaunch() {
      this._noiseBurst('bandpass', 1600, 720, 0.28, 0.14);
      this._tone('sawtooth', 420, 920, 0.18, 0.08);
    }

    playMineDrop() {
      this._tone('square', 320, 190, 0.09, 0.09);
    }

    playTurretPop() {
      this._tone('triangle', 640, 290, 0.055, 0.06);
    }

    playGatlingTick() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      if (now - this._lastShootTime < 0.055) return;
      this._lastShootTime = now;
      this._tone('sawtooth', 380 + Math.random() * 90, 150, 0.045, 0.055);
    }

    playTeslaZap() {
      this._tone('sawtooth', 1240, 280, 0.14, 0.11);
      this._noiseBurst('bandpass', 2800, 1100, 0.12, 0.09);
    }

    playFlamerPuff() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      if (now - this._lastShootTime < 0.075) return;
      this._lastShootTime = now;
      this._noiseBurst('lowpass', 920, 320, 0.12, 0.09);
    }

    playShieldHit() {
      this._tone('sine', 960, 420, 0.2, 0.18);
      this._tone('triangle', 1420, 680, 0.16, 0.1);
    }

    playAaFire() {
      this._tone('triangle', 125, 42, 0.24, 0.19);
      this._noiseBurst('lowpass', 580, 120, 0.24, 0.17);
    }

    playAaFlyby() {
      this._noiseBurst('bandpass', 1900, 340, 0.36, 0.28);
      this._tone('sine', 560, 140, 0.34, 0.16);
    }

    playBombWhistle() {
      this._tone('sine', 1180, 310, 0.54, 0.085);
    }

    playGroundBoom() {
      this._tone('triangle', 95, 24, 0.52, 0.36);
      this._noiseBurst('lowpass', 880, 75, 0.56, 0.34);
    }

    playBiomeChime(notes) {
      if (!this._canPlay() || !notes) return;
      try {
        const now = this.ctx.currentTime;
        notes.forEach((freq, i) => {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.0001, now + i * 0.11);
          gain.gain.linearRampToValueAtTime(0.055, now + i * 0.11 + 0.05);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 1.0);
          osc.connect(gain);
          gain.connect(this.master);
          osc.start(now + i * 0.11);
          osc.stop(now + i * 0.11 + 1.1);
        });
      } catch (err) {
        // Ignore
      }
    }
  }

  SB.Audio = {
    AudioEngine
  };
})(window.Skybirds = window.Skybirds || {});
