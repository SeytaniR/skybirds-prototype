(function (SB) {
  'use strict';

  const { clamp, lerp } = SB.Noise;
  const { World } = SB.World;
  const { Aircraft } = SB.Aircraft;
  const { Atmosphere } = SB.Atmosphere;
  const { AudioEngine } = SB.Audio;
  const { Controls } = SB.Controls;
  const { HUD } = SB.HUD;

  function randomSeed() {
    return Math.floor(100000 + Math.random() * 899999);
  }

  function start() {
    const canvas = document.getElementById('game-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    function resize() {
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = viewW + 'px';
      canvas.style.height = viewH + 'px';
    }
    resize();
    window.addEventListener('resize', resize);

    let seed = 482719;
    const world = new World(seed);
    const aircraft = new Aircraft(0, 0);
    const atmosphere = new Atmosphere(seed);
    const audio = new AudioEngine();

    let baseZoom = viewW < 640 ? 0.85 : 1.05;
    const zoomLevels = [0.72, 0.9, 1.05, 1.28, 1.5];
    let currentZoom = baseZoom;

    let camX = aircraft.x;
    let camY = aircraft.y;

    let hud;
    let controls;

    function applyNewSeed() {
      seed = randomSeed();
      world.setSeed(seed);
      atmosphere.setSeed(seed);
      aircraft.reset(0, 0);
      camX = aircraft.x;
      camY = aircraft.y;
      hud.currentBiomeId = null;
      hud.setSeedLabel(seed);
    }

    hud = new HUD(world, {
      onToggleAudio: () => audio.toggle(),
      onToggleSteer: () => controls.toggleSteerMode(),
      onCycleZoom: () => {
        let idx = zoomLevels.findIndex((z) => z > baseZoom + 0.03);
        if (idx === -1) idx = 0;
        baseZoom = zoomLevels[idx];
        return baseZoom;
      },
      onNewSeed: applyNewSeed,
      onBoostChange: (active) => {
        audio.unlock();
        controls.setTouchBoost(active);
      },
      onBiomeChange: (biome) => {
        audio.playBiomeChime(biome.chime);
      }
    });
    hud.setSeedLabel(seed);
    hud.setZoomLabel(baseZoom);

    controls = new Controls(canvas, {
      onFirstInput: () => {
        hud.dismissWelcome();
        audio.unlock();
      },
      onToggleHud: () => hud.toggleHidden(),
      onToggleAudio: () => {
        const on = audio.toggle();
        hud.setAudioLabel(on);
      },
      onNewSeed: applyNewSeed,
      onWheelZoom: (delta) => {
        baseZoom = clamp(baseZoom + delta, 0.65, 1.6);
        hud.setZoomLabel(baseZoom);
      }
    });

    let lastTime = performance.now();
    let elapsed = 0;

    function frame(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      // Compute plane screen position for accurate mouse-follow vector
      const planeScreenX = (aircraft.x - camX) * currentZoom + viewW * 0.5;
      const planeScreenY = (aircraft.y - camY) * currentZoom + viewH * 0.5;

      const input = controls.getInput(viewW, viewH, planeScreenX, planeScreenY);
      aircraft.update(dt, input);

      // Smooth camera lead-ahead in direction of flight
      const leadDist = 64 + aircraft.boostHeat * 42;
      const targetCamX = aircraft.x + Math.cos(aircraft.angle) * leadDist;
      const targetCamY = aircraft.y + Math.sin(aircraft.angle) * leadDist;
      camX = lerp(camX, targetCamX, Math.min(1, dt * 4.8));
      camY = lerp(camY, targetCamY, Math.min(1, dt * 4.8));

      // Slight dynamic zoom-out during boost for exhilarating speed feel
      const targetZoom = baseZoom * (1 - aircraft.boostHeat * 0.11);
      currentZoom = lerp(currentZoom, targetZoom, Math.min(1, dt * 4.2));

      // Update audio & HUD
      const biome = world.getBiomeAt(aircraft.x, aircraft.y);
      audio.update(aircraft.speed, aircraft.boostHeat);
      hud.update(dt, aircraft, biome);

      // Render world
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.save();
      ctx.translate(viewW * 0.5, viewH * 0.5);
      ctx.scale(currentZoom, currentZoom);
      ctx.translate(-camX, -camY);

      world.render(ctx, camX, camY, viewW, viewH, currentZoom, elapsed);
      atmosphere.drawCloudShadows(ctx, camX, camY, viewW, viewH, currentZoom, elapsed);
      aircraft.draw(ctx);

      ctx.restore();

      // Foreground parallax clouds, speed wind motes, and warm golden-hour vignette
      atmosphere.drawParallaxClouds(ctx, camX, camY, viewW, viewH, currentZoom, elapsed);
      atmosphere.drawWindMotes(ctx, viewW, viewH, aircraft, dt);
      atmosphere.drawVignette(ctx, viewW, viewH);

      // Mobile virtual thumbstick overlay
      controls.drawThumbstick(ctx);

      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})(window.Skybirds = window.Skybirds || {});
