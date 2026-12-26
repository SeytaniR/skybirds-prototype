(function (SB) {
  'use strict';

  const { clamp, lerp } = SB.Noise;
  const { World } = SB.World;
  const { SpriteBank } = SB.Sprites;
  const { CombatManager } = SB.Combat;
  const { Aircraft } = SB.Aircraft;
  const { CrabBoss } = SB.CrabBoss;
  const { CentipedeBoss } = SB.CentipedeBoss;
  const { KamikazeManager } = SB.Kamikaze;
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
    let buildConfig = SB.Modular ? SB.Modular.loadSavedConfig() : null;
    const aircraft = new Aircraft(0, 0, sprites, buildConfig);
    const crab = new CrabBoss(sprites);
    const centipede = new CentipedeBoss(sprites);
    const kamikaze = new KamikazeManager(sprites, isTouch);
    const ground = new SB.GroundEnemies.GroundEnemyManager(sprites, isTouch);
    const weather = new WeatherSystem(sprites, isTouch);
    const atmosphere = new Atmosphere(seed);
    const audio = new AudioEngine();

    // Enemy modes: 'ground' (default!) | 'kamikaze' | 'centipede' | 'crab' | 'all' | 'off'
    const enemyModes = ['ground', 'kamikaze', 'centipede', 'crab', 'all', 'off'];
    let enemyMode = 'ground';
    let resultShown = false;
    let hangarOpen = false;

    let baseZoom = viewW < 640 ? 0.76 : 0.94;
    const zoomLevels = [0.64, 0.80, 0.94, 1.12, 1.34];
    let currentZoom = baseZoom;

    let camX = aircraft.x;
    let camY = aircraft.y;

    function getEnemyButtonInfo() {
      switch (enemyMode) {
        case 'ground': return { label: 'Chefe: Torres AA', cls: 'combat-on' };
        case 'kamikaze': return { label: 'Chefe: Drones', cls: 'combat-on' };
        case 'centipede': return { label: 'Chefe: Centopeia', cls: 'cent-on' };
        case 'crab': return { label: 'Chefe: Caranguejo', cls: 'combat-on' };
        case 'all': return { label: 'Chefe: Todos!', cls: 'combat-on' };
        default: return { label: 'Chefe: OFF', cls: '' };
      }
    }

    function spawnEnemiesForMode() {
      combat.reset();
      weather.reset();
      aircraft.hp = aircraft.maxHp;
      aircraft.shield = aircraft.maxShield;
      aircraft.invulnTimer = 0.6;
      aircraft.hooked = false;
      aircraft.poisonTimer = 0;
      aircraft.kbVx = 0;
      aircraft.kbVy = 0;

      crab.deactivate();
      centipede.deactivate();
      kamikaze.setActive(false);
      ground.setActive(false);

      const cosA = Math.cos(aircraft.angle);
      const sinA = Math.sin(aircraft.angle);
      const perpX = -sinA;
      const perpY = cosA;

      if (enemyMode === 'ground') {
        ground.setActive(true);
        ground.spawnInitialCluster(aircraft, world);
      } else if (enemyMode === 'kamikaze') {
        kamikaze.setActive(true);
        kamikaze.spawnInitialPair(aircraft, camX, camY, viewW, viewH, currentZoom);
      } else if (enemyMode === 'centipede') {
        const dist = isTouch ? 360 : 420;
        centipede.spawn(aircraft.x + cosA * dist, aircraft.y + sinA * dist, aircraft.angle);
      } else if (enemyMode === 'crab') {
        const dist = isTouch ? 340 : 400;
        crab.spawn(aircraft.x + cosA * dist, aircraft.y + sinA * dist, aircraft.angle);
      } else if (enemyMode === 'all') {
        const dist = isTouch ? 380 : 440;
        centipede.spawn(aircraft.x + cosA * dist + perpX * 150, aircraft.y + sinA * dist + perpY * 150, aircraft.angle);
        crab.spawn(aircraft.x + cosA * dist - perpX * 150, aircraft.y + sinA * dist - perpY * 150, aircraft.angle);
        kamikaze.setActive(true);
        kamikaze.spawnTimer = 1.6;
        ground.setActive(true);
        ground.spawnInitialCluster(aircraft, world);
      }
      resultShown = false;
    }

    spawnEnemiesForMode();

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
      spawnEnemiesForMode();
    }

    function retryBattle() {
      if (enemyMode === 'off') enemyMode = 'ground';
      const info = getEnemyButtonInfo();
      hud.setCombatModeUI(info.label, info.cls);
      aircraft.reset(0, 0);
      camX = aircraft.x;
      camY = aircraft.y;
      spawnEnemiesForMode();
    }

    function enterFreeMode() {
      enemyMode = 'off';
      const info = getEnemyButtonInfo();
      hud.setCombatModeUI(info.label, info.cls);
      crab.deactivate();
      centipede.deactivate();
      kamikaze.setActive(false);
      ground.setActive(false);
      combat.reset();
      aircraft.hp = aircraft.maxHp;
      aircraft.hooked = false;
      aircraft.poisonTimer = 0;
      resultShown = false;
    }

    hud = new HUD(world, {
      getSprites: () => sprites,
      getBuildConfig: () => aircraft.buildConfig,
      onHangarToggle: (isOpen) => {
        hangarOpen = !!isOpen;
        if (hangarOpen) hud.dismissWelcome();
      },
      onApplyBuild: (cfg) => {
        buildConfig = SB.Modular ? SB.Modular.sanitizeConfig(cfg) : cfg;
        if (SB.Modular) SB.Modular.saveConfig(buildConfig);
        aircraft.applyBuild(buildConfig, true);
        aircraft.invulnTimer = 0.7;
        aircraft.poisonTimer = 0;
        hud.lastHp = -1;
        hud.lastShield = -1;
        hud.lastMaxShield = -1;
        hud.dismissWelcome();
        if (combat) combat.spawnExplosion(aircraft.x, aircraft.y, 0.55);
      },
      onToggleCombat: () => {
        enemyMode = enemyModes[(enemyModes.indexOf(enemyMode) + 1) % enemyModes.length];
        hud.hideResult();
        spawnEnemiesForMode();
        return getEnemyButtonInfo();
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
    const initBtn = getEnemyButtonInfo();
    hud.setCombatModeUI(initBtn.label, initBtn.cls);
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
        baseZoom = clamp(baseZoom + delta, 0.60, 1.48);
        hud.setZoomLabel(baseZoom);
      }
    });

    function drawOffscreenArrow(c, tx, ty, color, stroke) {
      const sx = (tx - camX) * currentZoom + viewW * 0.5;
      const sy = (ty - camY) * currentZoom + viewH * 0.5;
      const margin = 42;
      if (sx > margin && sx < viewW - margin && sy > margin && sy < viewH - margin) return;

      const ang = Math.atan2(sy - viewH * 0.5, sx - viewW * 0.5);
      const px = clamp(viewW * 0.5 + Math.cos(ang) * (viewW * 0.44), margin, viewW - margin);
      const py = clamp(viewH * 0.5 + Math.sin(ang) * (viewH * 0.42), margin, viewH - margin);

      c.save();
      c.translate(px, py);
      c.rotate(ang);
      c.fillStyle = color;
      c.strokeStyle = stroke;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(13, 0);
      c.lineTo(-8, -8);
      c.lineTo(-4, 0);
      c.lineTo(-8, 8);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }

    function getPrimaryBoss() {
      const alive = [];
      if (centipede.active && !centipede.defeated) alive.push(centipede);
      if (crab.active && !crab.defeated) alive.push(crab);
      if (alive.length === 0) return null;
      if (alive.length === 1) return alive[0];
      const dc = Math.hypot(centipede.x - aircraft.x, centipede.y - aircraft.y);
      const dk = Math.hypot(crab.x - aircraft.x, crab.y - aircraft.y);
      return dc <= dk ? centipede : crab;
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

      const bosses = [crab, centipede];
      const allTargets = [crab, centipede, kamikaze];

      if (hangarOpen) {
        if (hud.renderHangarPreview) hud.renderHangarPreview(elapsed);
      } else if (!resultShown) {
        aircraft.update(dt, input, allTargets, combat, audio);
        if (crab.active) crab.update(dt, aircraft, combat, audio);
        if (centipede.active) centipede.update(dt, aircraft, combat, audio);
        kamikaze.update(dt, aircraft, bosses, camX, camY, viewW, viewH, currentZoom, combat, audio);
        ground.update(dt, aircraft, world, camX, camY, viewW, viewH, currentZoom, combat, audio);
        weather.update(dt, aircraft, camX, camY, viewW, viewH, currentZoom, combat, audio);
        combat.update(dt, aircraft, bosses, audio, kamikaze);

        // Victory / Defeat detection
        if (aircraft.hp <= 0) {
          resultShown = true;
          const cause = aircraft.poisonTimer > 0
            ? 'O veneno ácido da Centopeia corroeu sua aeronave!'
            : enemyMode === 'ground'
              ? 'Uma Torre Antiaérea abateu sua aeronave!'
              : enemyMode === 'kamikaze'
                ? 'Um Drone Kamikaze explodiu sua aeronave!'
                : 'Sua aeronave foi abatida nos céus do arquipélago!';
          setTimeout(() => hud.showResult(false, cause), 650);
        } else if (enemyMode !== 'off' && enemyMode !== 'kamikaze' && enemyMode !== 'ground') {
          const allCleared =
            (!crab.active || (crab.defeated && !crab.active)) &&
            (!centipede.active || (centipede.defeated && !centipede.active)) &&
            (crab.defeated || centipede.defeated);
          if (allCleared && !crab.active && !centipede.active) {
            resultShown = true;
            kamikaze.setActive(false);
            ground.setActive(false);
            const msg = enemyMode === 'all'
              ? 'Você sobreviveu ao Caranguejo, à Centopeia, aos Drones E às Torres AA!'
              : enemyMode === 'centipede'
                ? 'A Centopeia Ácida foi destruída em pedaços!'
                : 'O Caranguejo de Ferro foi destruído nos céus do arquipélago!';
            hud.showResult(true, msg);
          }
        }
      } else {
        ground.update(dt, null, world, camX, camY, viewW, viewH, currentZoom, combat, audio);
        weather.update(dt, null, camX, camY, viewW, viewH, currentZoom, combat, audio);
        combat.update(dt, aircraft, bosses, audio, null);
      }

      const primaryBoss = getPrimaryBoss();
      let targetCamX = aircraft.x + Math.cos(aircraft.angle) * (48 + aircraft.boostHeat * 36);
      let targetCamY = aircraft.y + Math.sin(aircraft.angle) * (48 + aircraft.boostHeat * 36);
      if (primaryBoss) {
        const bDist = Math.hypot(primaryBoss.x - aircraft.x, primaryBoss.y - aircraft.y);
        if (bDist < 780) {
          targetCamX = lerp(targetCamX, primaryBoss.x, 0.22);
          targetCamY = lerp(targetCamY, primaryBoss.y, 0.22);
        }
      }
      if (!hangarOpen) {
        camX = lerp(camX, targetCamX, Math.min(1, dt * 5.0));
        camY = lerp(camY, targetCamY, Math.min(1, dt * 5.0));
        const targetZoom = baseZoom * (1 - aircraft.boostHeat * 0.10);
        currentZoom = lerp(currentZoom, targetZoom, Math.min(1, dt * 4.2));
      }

      const biome = world.getBiomeAt(aircraft.x, aircraft.y);
      audio.update(aircraft.speed, aircraft.boostHeat);
      hud.update(dt, aircraft, primaryBoss, bosses, biome, currentFps, weather.getHudBadge(), kamikaze, ground);

      // Render world
      const [shakeX, shakeY] = combat.getShakeOffset();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.save();
      ctx.translate(viewW * 0.5 + shakeX, viewH * 0.5 + shakeY);
      ctx.scale(currentZoom, currentZoom);
      ctx.translate(-camX, -camY);

      world.render(ctx, camX, camY, viewW, viewH, currentZoom, elapsed);
      ground.drawGroundPass(ctx, aircraft);
      atmosphere.drawCloudShadows(ctx, camX, camY, viewW, viewH, currentZoom, elapsed);

      crab.draw(ctx);
      centipede.draw(ctx);
      kamikaze.draw(ctx);
      weather.drawHazardsWorld(ctx);
      combat.drawProjectiles(ctx);
      aircraft.draw(ctx);
      combat.drawVfx(ctx);

      ctx.restore();

      atmosphere.drawParallaxClouds(ctx, camX, camY, viewW, viewH, currentZoom, elapsed, weather.stormIntensity);
      atmosphere.drawWindMotes(ctx, viewW, viewH, aircraft, dt);
      atmosphere.drawVignette(ctx, viewW, viewH);

      weather.drawOverlayScreen(ctx, viewW, viewH, camX, camY, currentZoom);

      // Cinema-3D rising flak shots zooming past the screen glass ABOVE clouds & vignette!
      ground.drawCameraFlybyPass(ctx, camX, camY, viewW, viewH, currentZoom);

      if (aircraft.poisonTimer > 0 && aircraft.hp > 0) {
        const pAlpha = 0.18 + 0.1 * Math.sin(elapsed * 10);
        const maxR = Math.hypot(viewW, viewH) * 0.6;
        const pg = ctx.createRadialGradient(viewW * 0.5, viewH * 0.5, maxR * 0.42, viewW * 0.5, viewH * 0.5, maxR);
        pg.addColorStop(0, 'rgba(0,0,0,0)');
        pg.addColorStop(1, 'rgba(84, 255, 42, ' + pAlpha.toFixed(3) + ')');
        ctx.fillStyle = pg;
        ctx.fillRect(0, 0, viewW, viewH);
      }

      if (crab.active && !crab.defeated) drawOffscreenArrow(ctx, crab.x, crab.y, '#ff4438', '#ffe6a3');
      if (centipede.active && !centipede.defeated) drawOffscreenArrow(ctx, centipede.x, centipede.y, '#7eff42', '#173014');
      for (let i = 0; i < kamikaze.drones.length; i++) {
        const d = kamikaze.drones[i];
        drawOffscreenArrow(ctx, d.x, d.y, '#ff8e36', '#fff2be');
      }
      for (let i = 0; i < ground.turrets.length; i++) {
        const t = ground.turrets[i];
        drawOffscreenArrow(ctx, t.x, t.y, '#ffbe44', '#2c1a0a');
      }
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
