(function (SB) {
  'use strict';

  /**
   * Procedural Web Audio engine:
   * - Warm filtered propeller drone modulating with speed & boost
   * - High-altitude wind ambience
   * - Soft harmonic chime when discovering a new biome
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

        // Propeller drone (warm triangle + sawtooth sub passed through low-pass filter)
        this.propFilter = this.ctx.createBiquadFilter();
        this.propFilter.type = 'lowpass';
        this.propFilter.frequency.value = 180;
        this.propFilter.Q.value = 2.2;

        this.propGain = this.ctx.createGain();
        this.propGain.gain.value = 0.22;

        this.propOsc = this.ctx.createOscillator();
        this.propOsc.type = 'sawtooth';
        this.propOsc.frequency.value = 54;

        this.propSub = this.ctx.createOscillator();
        this.propSub.type = 'triangle';
        this.propSub.frequency.value = 27;

        // Subtle rhythmic chug LFO
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 11;
        lfoGain.gain.value = 18;
        lfo.connect(lfoGain);
        lfoGain.connect(this.propFilter.frequency);
        lfo.start();

        this.propOsc.connect(this.propFilter);
        this.propSub.connect(this.propFilter);
        this.propFilter.connect(this.propGain);
        this.propGain.connect(this.master);

        this.propOsc.start();
        this.propSub.start();

        // Soft looping pink-ish wind noise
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
        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;
        noise.loop = true;

        this.windFilter = this.ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.frequency.value = 340;
        this.windFilter.Q.value = 0.9;

        this.windGain = this.ctx.createGain();
        this.windGain.gain.value = 0.14;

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
        this.master.gain.setTargetAtTime(this.enabled ? 0.28 : 0.0, now, 0.12);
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
      this.propFilter.frequency.setTargetAtTime(160 + norm * 240 + boostHeat * 320, now, 0.08);
      this.propGain.gain.setTargetAtTime(0.16 + boostHeat * 0.12, now, 0.08);

      this.windFilter.frequency.setTargetAtTime(280 + norm * 420 + boostHeat * 360, now, 0.1);
      this.windGain.gain.setTargetAtTime(0.10 + norm * 0.12 + boostHeat * 0.14, now, 0.1);
    }

    playBiomeChime(notes) {
      if (!this.ready || !this.enabled || !this.ctx || !notes) return;
      try {
        const now = this.ctx.currentTime;
        notes.forEach((freq, i) => {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.0001, now + i * 0.11);
          gain.gain.linearRampToValueAtTime(0.065, now + i * 0.11 + 0.05);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 1.15);
          osc.connect(gain);
          gain.connect(this.master);
          osc.start(now + i * 0.11);
          osc.stop(now + i * 0.11 + 1.25);
        });
      } catch (err) {
        // Ignore audio scheduling errors
      }
    }
  }

  SB.Audio = {
    AudioEngine
  };
})(window.Skybirds = window.Skybirds || {});
