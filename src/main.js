(function (SB) {
  'use strict';

  const { clamp, lerp } = SB.Noise;
  const { World } = SB.World;
  const { SpriteBank } = SB.Sprites;
  const { CombatManager } = SB.Combat;
  const { Aircraft } = SB.Aircraft;
  const { CrabBoss } = SB.CrabBoss;
  const { WeatherSystem } = SB.Weather;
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

    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, isTouch ? 1.25 : 1.5);

    function resize() {
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, isTouch ? 1.25 : 1.5);
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = viewW + 'px';
      canvas.style.height = viewH + 'px';
    }
    resize();
    window.addEventListener('resize', resize);

    let seed = 482719;
    const sprites = new SpriteBank();
    const world = new World(seed);
    const combat = new CombatManager();
    const aircraft = new Aircraft(0, 0, sprites);
    const boss = new CrabBoss(sprites);
    const weather = new WeatherSystem(sprites, isTouch);
    const atmosphere = new Atmosphere(seed);
    const audio = new AudioEngine();

    let combatMode = true;
    let resultShown = false;

    function spawnBossAhead() {
      combat.reset();
      weather.reset();
      aircraft.hp = aircraft.maxHp;
      aircraft.invulnTimer = 0.6;
      aircraft.hooked = false;
      aircraft.kbVx = 0;
      aircraft.kbVy = 0;
      const dist = isTouch ? 340 : 400;
      boss.spawn(
        aircraft.x + Math.cos(aircraft.angle) * dist,
        aircraft.y + Math.sin(aircraft.angle) * dist,
        aircraft.angle
      );
      resultShown = false;
    }

    spawnBossAhead();

    let baseZoom = viewW < 640 ? 0.78 : 0.96;
    const zoomLevels = [0.68, 0.84, 0.96, 1.15, 1.38];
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
      hud.hideResult();
      if (combatMode) spawnBossAhead();
      else {
        boss.deactivate();
        combat.reset();
        weather.reset();
      }
    }

    function retryBattle() {
      combatMode = true;
      hud.setCombatLabel(true);
      aircraft.reset(0, 0);
      camX = aircraft.x;
      camY = aircraft.y;
      spawnBossAhead();
    }

    function enterFreeMode() {
      combatMode = false;
      hud.setCombatLabel(false);
      boss.deactivate();
      combat.reset();
      aircraft.hp = aircraft.maxHp;
      aircraft.hooked = false;
      resultShown = false;
    }

    hud = new HUD(world, {
      onToggleCombat: () => {
        combatMode = !combatMode;
        hud.hideResult();
        if (combatMode) {
          spawnBossAhead();
        } else {
          boss.deactivate();
          combat.reset();
          aircraft.hp = aircraft.maxHp;
          aircraft.hooked = false;
          resultShown = false;
        }
        return combatMode;
      },
      onCycleWeather: () => {
        audio.unlock();
        const mode = weather.cycleMode();
        if (mode === 'rad_storm') {
          weather.stormIntensity = Math.max(weather.stormIntensity, 0.65);
          weather.hazardSpawnTimer = 0.25;
        }
        return {
          label: weather.getModeButtonLabel(),
          isRad: mode === 'rad_storm'
        };
      },
      onToggleAudio: () => audio.toggle(),
      onToggleSteer: () => controls.toggleSteerMode(),
      onToggleAutoFire: () => {
        aircraft.autoFire = !aircraft.autoFire;
        return aircraft.autoFire;
      },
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
      },
      onRetry: retryBattle,
      onFreeMode: enterFreeMode
    });
    hud.setSeedLabel(seed);
    hud.setZoomLabel(baseZoom);
    hud.setCombatLabel(combatMode);
    hud.setAutoFireLabel(aircraft.autoFire);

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
      onToggleAutoFire: () => {
        aircraft.autoFire = !aircraft.autoFire;
        hud.setAutoFireLabel(aircraft.autoFire);
      },
      onNewSeed: applyNewSeed,
      onWheelZoom: (delta) => {
        baseZoom = clamp(baseZoom + delta, 0.62, 1.5);
        hud.setZoomLabel(baseZoom);
      }
    });

    function drawBossOffscreenIndicator(c) {
      if (!boss.active || boss.defeated) return;
      const sx = (boss.x - camX) * currentZoom + viewW * 0.5;
      const sy = (boss.y - camY) * currentZoom + viewH * 0.5;
      const margin = 42;
      if (sx > margin && sx < viewW - margin && sy > margin && sy < viewH - margin) return;

      const ang = Math.atan2(sy - viewH * 0.5, sx - viewW * 0.5);
      const px = clamp(viewW * 0.5 + Math.cos(ang) * (viewW * 0.44), margin, viewW - margin);
      const py = clamp(viewH * 0.5 + Math.sin(ang) * (viewH * 0.42), margin, viewH - margin);

      c.save();
      c.translate(px, py);
      c.rotate(ang);
      c.fillStyle = '#ff4438';
      c.strokeStyle = '#ffe6a3';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(14, 0);
      c.lineTo(-9, -9);
      c.lineTo(-5, 0);
      c.lineTo(-9, 9);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }

    let lastTime = performance.now();
    let elapsed = 0;
    let fpsAccum = 0;
    let fpsFrames = 0;
    let currentFps = 60;

    function frame(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      fpsAccum += dt;
      fpsFrames++;
      if (fpsAccum >= 0.45) {
        currentFps = fpsFrames / fpsAccum;
        fpsAccum = 0;
        fpsFrames = 0;
      }

      const planeScreenX = (aircraft.x - camX) * currentZoom + viewW * 0.5;
      const planeScreenY = (aircraft.y - camY) * currentZoom + viewH * 0.5;

      const input = controls.getInput(viewW, viewH, planeScreenX, planeScreenY);

      if (!resultShown) {
        aircraft.update(dt, input, boss, combat, audio);
        if (combatMode && boss.active) {
          boss.update(dt, aircraft, combat, audio);
        }
        weather.update(dt, aircraft, camX, camY, viewW, viewH, currentZoom, combat, audio);
        combat.update(dt, aircraft, boss, audio);

        // Victory / Defeat detection (also triggers if radioactive storm destroys the player!)
        if (!resultShown) {
          if (aircraft.hp <= 0) {
            resultShown = true;
            setTimeout(() => hud.showResult(false), 650);
          } else if (combatMode && boss.defeated && !boss.active) {
            resultShown = true;
            hud.showResult(true);
          }
        }
      } else {
        weather.update(dt, null, camX, camY, viewW, viewH, currentZoom, combat, audio);
        combat.update(dt, aircraft, boss, audio);
      }

      let targetCamX = aircraft.x + Math.cos(aircraft.angle) * (48 + aircraft.boostHeat * 36);
      let targetCamY = aircraft.y + Math.sin(aircraft.angle) * (48 + aircraft.boostHeat * 36);
      if (boss.active && !boss.defeated) {
        const bDist = Math.hypot(boss.x - aircraft.x, boss.y - aircraft.y);
        if (bDist < 760) {
          targetCamX = lerp(targetCamX, boss.x, 0.24);
          targetCamY = lerp(targetCamY, boss.y, 0.24);
        }
      }
      camX = lerp(camX, targetCamX, Math.min(1, dt * 5.0));
      camY = lerp(camY, targetCamY, Math.min(1, dt * 5.0));

      const targetZoom = baseZoom * (1 - aircraft.boostHeat * 0.10);
      currentZoom = lerp(currentZoom, targetZoom, Math.min(1, dt * 4.2));

      const biome = world.getBiomeAt(aircraft.x, aircraft.y);
      audio.update(aircraft.speed, aircraft.boostHeat);
      hud.update(dt, aircraft, boss, biome, currentFps, weather.getHudBadge());

      // Render world
      const [shakeX, shakeY] = combat.getShakeOffset();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.save();
      ctx.translate(viewW * 0.5 + shakeX, viewH * 0.5 + shakeY);
      ctx.scale(currentZoom, currentZoom);
      ctx.translate(-camX, -camY);

      world.render(ctx, camX, camY, viewW, viewH, currentZoom, elapsed);
      atmosphere.drawCloudShadows(ctx, camX, camY, viewW, viewH, currentZoom, elapsed);

      // Entities, Radioactive Hazards & Combat Layers
      boss.draw(ctx);
      weather.drawHazardsWorld(ctx);
      combat.drawProjectiles(ctx);
      aircraft.draw(ctx);
      combat.drawVfx(ctx);

      ctx.restore();

      // Parallax clouds (turbulent green-slate during storm), wind motes, vignette
      atmosphere.drawParallaxClouds(ctx, camX, camY, viewW, viewH, currentZoom, elapsed, weather.stormIntensity);
      atmosphere.drawWindMotes(ctx, viewW, viewH, aircraft, dt);
      atmosphere.drawVignette(ctx, viewW, viewH);

      // Weather lighting tint, acid rain streaks, lightning flashes & hazard edge warnings
      weather.drawOverlayScreen(ctx, viewW, viewH, camX, camY, currentZoom);

      drawBossOffscreenIndicator(ctx);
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
