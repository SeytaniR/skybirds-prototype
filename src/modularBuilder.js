(function (SB) {
  'use strict';

  const { clamp } = SB.Noise;

  const STORAGE_KEY = 'skybirds_modular_build_v1';

  const SLOT_ORDER = ['hull', 'cabin', 'lift', 'prop', 'front', 'side', 'rear'];

  const SLOT_LABELS = {
    hull: 'Chassi',
    cabin: 'Cabine',
    lift: 'Sustentação',
    prop: 'Propulsor',
    front: 'Arma Frontal',
    side: 'Armas Laterais',
    rear: 'Arma Traseira'
  };

  const MODULES = {
    hull: [
      { id: 'crimson',  name: 'Caça Carmesim',  tag: 'Leve & Ágil',       maxHp: 90,  speed: 20,  turn: 0.4,  kbResist: 0.0,  weight: 1.0 },
      { id: 'ironclad', name: 'Blindado Ferro', tag: '+40 HP · Pesado',   maxHp: 130, speed: -22, turn: -0.5, kbResist: 0.42, weight: 1.7 }
    ],
    cabin: [
      { id: 'ace',  name: 'Cabine Ás',     tag: '+15% Cadência',         maxHp: 0,  fireRate: 1.15, poisonResist: 0.0,  weight: 0.2 },
      { id: 'dome', name: 'Domo Blindado', tag: '+35 HP · -40% Veneno',  maxHp: 35, fireRate: 1.0,  poisonResist: 0.40, weight: 0.5 }
    ],
    lift: [
      { id: 'biplane', name: 'Asas Biplano',   tag: 'Equilibrado',           speed: 0,   boost: 0,  minSpd: 95, turn: 0.2,  weight: 0.4 },
      { id: 'delta',   name: 'Asas Delta',     tag: '+42 Vel · +45 Turbo',   speed: 42,  boost: 45, minSpd: 135, turn: -0.45, weight: 0.5 },
      { id: 'rotors',  name: 'Rotores Duplos', tag: 'Giro Rápido · Paira!',  speed: -26, boost: -20, minSpd: 32, turn: 2.1,  weight: 0.6 }
    ],
    prop: [
      { id: 'propeller', name: 'Hélice Frontal',  tag: 'Turbo Recarga Rápida', speed: 0,  boost: 0,  boostRegen: 0.34, boostDrain: 0.30, weight: 0.2 },
      { id: 'rockets',   name: 'Foguetes Duplos', tag: '+30 Vel · Rastro Fogo', speed: 30, boost: 75, boostRegen: 0.22, boostDrain: 0.40, weight: 0.6 }
    ],
    front: [
      { id: 'mg',     name: 'Metralhadora x2', tag: 'Tiro Rápido',            firepower: 28, weight: 0.2 },
      { id: 'cannon', name: 'Canhão Pesado',   tag: '46 Dano · Explosivo',    firepower: 36, weight: 0.5 }
    ],
    side: [
      { id: 'none',      name: 'Nenhuma',          tag: '+15 Vel · Leve',       speed: 15, firepower: 0,  weight: 0.0 },
      { id: 'wing_guns', name: 'Canhões de Asa',   tag: '+2 Tiros em Leque',    speed: -8, firepower: 22, weight: 0.4 },
      { id: 'missiles',  name: 'Micro-Mísseis',    tag: 'Teleguiados',          speed: -10, firepower: 26, weight: 0.5 }
    ],
    rear: [
      { id: 'none',   name: 'Nenhuma',           tag: '+12 Vel · +Manobra',   speed: 12, turn: 0.35, firepower: 0,  weight: 0.0 },
      { id: 'turret', name: 'Torreta Auto 360°', tag: 'Mira Sozinha',         speed: -12, turn: -0.2, firepower: 22, weight: 0.5 },
      { id: 'mines',  name: 'Minas Aéreas',      tag: 'Explode Perseguidores', speed: -8, turn: -0.1, firepower: 20, weight: 0.4 }
    ]
  };

  const PRESETS = [
    {
      name: 'Ás Clássico',
      cfg: { hull: 'crimson', cabin: 'ace', lift: 'biplane', prop: 'propeller', front: 'mg', side: 'none', rear: 'none' }
    },
    {
      name: 'Giro-Tanque',
      cfg: { hull: 'ironclad', cabin: 'dome', lift: 'rotors', prop: 'propeller', front: 'cannon', side: 'wing_guns', rear: 'turret' }
    },
    {
      name: 'Interceptor',
      cfg: { hull: 'crimson', cabin: 'ace', lift: 'delta', prop: 'rockets', front: 'mg', side: 'missiles', rear: 'mines' }
    }
  ];

  function findMod(slot, id) {
    const list = MODULES[slot] || [];
    return list.find((m) => m.id === id) || list[0];
  }

  function sanitizeConfig(cfg) {
    const out = {};
    for (let i = 0; i < SLOT_ORDER.length; i++) {
      const slot = SLOT_ORDER[i];
      out[slot] = findMod(slot, cfg && cfg[slot]).id;
    }
    return out;
  }

  function loadSavedConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return sanitizeConfig(JSON.parse(raw));
    } catch (e) { /* ignore */ }
    // Default to a flashy showcase build so the player immediately sees modular parts!
    return sanitizeConfig(PRESETS[2].cfg);
  }

  function saveConfig(cfg) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeConfig(cfg)));
    } catch (e) { /* ignore */ }
  }

  function randomConfig() {
    const out = {};
    for (let i = 0; i < SLOT_ORDER.length; i++) {
      const slot = SLOT_ORDER[i];
      const list = MODULES[slot];
      out[slot] = list[Math.floor(Math.random() * list.length)].id;
    }
    return out;
  }

  function computeStats(rawCfg) {
    const cfg = sanitizeConfig(rawCfg);
    const hull = findMod('hull', cfg.hull);
    const cabin = findMod('cabin', cfg.cabin);
    const lift = findMod('lift', cfg.lift);
    const prop = findMod('prop', cfg.prop);
    const front = findMod('front', cfg.front);
    const side = findMod('side', cfg.side);
    const rear = findMod('rear', cfg.rear);

    const totalWeight = hull.weight + cabin.weight + lift.weight + prop.weight + front.weight + side.weight + rear.weight;

    const maxHp = Math.round(hull.maxHp + cabin.maxHp);
    const cruiseSpeed = clamp(190 + hull.speed + lift.speed + prop.speed + side.speed + rear.speed, 130, 310);
    const boostSpeed = clamp(370 + lift.boost + prop.boost + hull.speed * 0.5, 290, 510);
    const minSpeed = lift.minSpd;
    const turnRate = clamp(3.55 + hull.turn + lift.turn + rear.turn, 2.3, 6.2);
    const fireRateMult = cabin.fireRate;
    const poisonResist = cabin.poisonResist;
    const kbResist = hull.kbResist;
    const boostDrain = prop.boostDrain;
    const boostRegen = prop.boostRegen;

    const firepowerRaw = (front.firepower * fireRateMult) + side.firepower + rear.firepower;

    return {
      cfg,
      totalWeight,
      maxHp,
      cruiseSpeed,
      boostSpeed,
      minSpeed,
      turnRate,
      fireRateMult,
      poisonResist,
      kbResist,
      boostDrain,
      boostRegen,
      // Normalized 0..100 HUD bars
      speedPct: clamp(Math.round(((cruiseSpeed - 125) / 170) * 100), 12, 100),
      maneuverPct: clamp(Math.round(((turnRate - 2.1) / 3.8) * 100), 12, 100),
      armorPct: clamp(Math.round(((maxHp - 70) / 100) * 100), 15, 100),
      firepowerPct: clamp(Math.round((firepowerRaw / 86) * 100), 18, 100)
    };
  }

  /**
   * Pre-bake static modular layers onto ONE 192x192 canvas + ONE 128x128 shadow canvas.
   * Ensures peak 60 FPS mobile rendering regardless of how many modules are mounted!
   */
  function bakeAircraft(rawCfg, sprites) {
    const cfg = sanitizeConfig(rawCfg);
    const size = 192;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const isIron = cfg.hull === 'ironclad';

    function drawPart(key, dx, dy, dw, dh) {
      if (!sprites || !sprites.isReady(key)) return false;
      const img = sprites.images[key];
      ctx.drawImage(img, cx + dx - dw * 0.5, cy + dy - dh * 0.5, dw, dh);
      return true;
    }

    // Layer 1: Rear Rocket Boosters (tucked slightly beneath hull & wings)
    if (cfg.prop === 'rockets') {
      drawPart('mod_prop_rockets', 0, isIron ? 26 : 24, 90, 86);
    }

    // Layer 2: Lift (Wings or Twin Rotor Struts)
    if (cfg.lift === 'biplane') {
      drawPart('mod_lift_biplane', 0, -10, 178, 118);
    } else if (cfg.lift === 'delta') {
      drawPart('mod_lift_delta', 0, -2, 176, 116);
    } else if (cfg.lift === 'rotors') {
      drawPart('mod_lift_rotors', 0, -4, 176, 116);
    }

    // Layer 3: Side Weapon Pods (mirrored cleanly on wings/outboard mounts)
    const sideOffsetX = isIron ? 44 : 38;
    const sideOffsetY = cfg.lift === 'biplane' ? -8 : (cfg.lift === 'delta' ? 2 : -6);
    if (cfg.side === 'missiles') {
      drawPart('mod_wpn_side_pod', -sideOffsetX, sideOffsetY, 38, 38);
      drawPart('mod_wpn_side_pod', sideOffsetX, sideOffsetY, 38, 38);
    } else if (cfg.side === 'wing_guns') {
      drawPart('mod_wpn_mg', -sideOffsetX, sideOffsetY - 2, 34, 34);
      drawPart('mod_wpn_mg', sideOffsetX, sideOffsetY - 2, 34, 34);
    }

    // Layer 4: Front Nose Weapon
    if (cfg.front === 'mg') {
      drawPart('mod_wpn_mg', 0, isIron ? -54 : -56, 36, 36);
    } else if (cfg.front === 'cannon') {
      drawPart('mod_wpn_cannon', 0, isIron ? -58 : -60, 44, 44);
    }

    // Layer 5: Central Fuselage Hull
    drawPart(isIron ? 'mod_hull_ironclad' : 'mod_hull_crimson', 0, 0, 112, 112);

    // Layer 6: Cabin mounted snugly onto the brass cockpit ring!
    const cabY = isIron ? -8 : -11;
    const cabSz = cfg.cabin === 'ace' ? 46 : 48;
    drawPart(cfg.cabin === 'ace' ? 'mod_cabin_ace' : 'mod_cabin_dome', 0, cabY, cabSz, cabSz);

    // Build crisp silhouette shadow canvas once
    const shSize = 128;
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = shSize;
    shadowCanvas.height = shSize;
    const sctx = shadowCanvas.getContext('2d');
    sctx.drawImage(canvas, 0, 0, shSize, shSize);
    sctx.globalCompositeOperation = 'source-in';
    sctx.fillStyle = '#091522';
    sctx.fillRect(0, 0, shSize, shSize);
    sctx.globalCompositeOperation = 'source-over';

    // Standardized socket coordinates in baked 192x192 space (relative to center cx, cy)
    const sockets = {
      propY: isIron ? -48 : -52,
      rotorY: -4,
      rotorX: 64.3,
      turretY: isIron ? 26 : 24,
      rocketY: isIron ? 60 : 56,
      rocketX: 20,
      sideX: sideOffsetX,
      sideY: sideOffsetY,
      cabY
    };

    return { canvas, shadowCanvas, sockets, size };
  }

  /**
   * Draw live animated modular overlays (propeller blur, spinning twin rotors,
   * rocket exhaust plumes, and 360° rotating rear defense turret) in aircraft-local
   * space (where 0,0 is center and nose faces UP / -Y).
   */
  function drawAnimatedOverlays(ctx, cfg, sprites, sockets, scaleFactor, time, boostHeat, turretLocalAngle) {
    const s = scaleFactor; // converts baked 192px coords to world/preview draw coords

    // 1. Live twin rocket plumes (prop === 'rockets')
    if (cfg.prop === 'rockets') {
      const flen = (18 + boostHeat * 30 + Math.sin(time * 58) * 5) * s;
      const fw = (7.5 + boostHeat * 4.5) * s;
      for (const side of [-1, 1]) {
        const rx = side * sockets.rocketX * s;
        const ry = sockets.rocketY * s;
        ctx.fillStyle = 'rgba(255, 136, 36, ' + (0.65 + boostHeat * 0.3).toFixed(3) + ')';
        ctx.beginPath();
        ctx.moveTo(rx - fw, ry);
        ctx.lineTo(rx, ry + flen);
        ctx.lineTo(rx + fw, ry);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 244, 172, 0.92)';
        ctx.beginPath();
        ctx.moveTo(rx - fw * 0.5, ry);
        ctx.lineTo(rx, ry + flen * 0.62);
        ctx.lineTo(rx + fw * 0.5, ry);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 2. Live spinning front brass propeller blur (prop === 'propeller')
    if (cfg.prop === 'propeller') {
      const py = sockets.propY * s;
      const bladeW = (28 + boostHeat * 4) * s;
      const alpha = 0.34 + 0.14 * Math.sin(time * (boostHeat > 0.3 ? 62 : 42));
      ctx.fillStyle = 'rgba(248, 224, 148, ' + alpha.toFixed(3) + ')';
      ctx.beginPath();
      ctx.ellipse(0, py, bladeW, 4.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      const sw = Math.sin(time * (boostHeat > 0.3 ? 62 : 42)) * bladeW;
      ctx.strokeStyle = 'rgba(255, 248, 210, 0.8)';
      ctx.lineWidth = 2.6 * s;
      ctx.beginPath();
      ctx.moveTo(-sw, py);
      ctx.lineTo(sw, py);
      ctx.stroke();
    }

    // 3. Live twin spinning gyrocopter rotor blades (lift === 'rotors')
    if (cfg.lift === 'rotors') {
      const rRad = 34 * s;
      for (const side of [-1, 1]) {
        const rx = side * sockets.rotorX * s;
        const ry = sockets.rotorY * s;
        ctx.save();
        ctx.translate(rx, ry);

        // Subtle translucent motion-blur disc
        ctx.fillStyle = 'rgba(246, 232, 184, 0.22)';
        ctx.strokeStyle = 'rgba(255, 242, 194, 0.55)';
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath();
        ctx.arc(0, 0, rRad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Spinning 3-blade rotor arms
        ctx.rotate(time * (side === -1 ? 19 : -19));
        ctx.fillStyle = 'rgba(54, 44, 34, 0.62)';
        for (let b = 0; b < 3; b++) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.fillRect(-2.5 * s, 0, 5.0 * s, rRad * 0.96);
        }
        // Brass center spinner cap
        ctx.fillStyle = '#e5bc64';
        ctx.beginPath();
        ctx.arc(0, 0, 4.2 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 4. Live 360° rotating automatic rear turret (rear === 'turret')
    if (cfg.rear === 'turret') {
      ctx.save();
      ctx.translate(0, sockets.turretY * s);
      ctx.rotate(turretLocalAngle || 0);
      if (sprites && sprites.isReady('mod_wpn_turret')) {
        const tSz = 42 * s;
        ctx.drawImage(sprites.images.mod_wpn_turret, -tSz * 0.5, -tSz * 0.5, tSz, tSz);
      } else {
        ctx.fillStyle = '#b9934c';
        ctx.beginPath();
        ctx.arc(0, 0, 12 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  SB.Modular = {
    SLOT_ORDER,
    SLOT_LABELS,
    MODULES,
    PRESETS,
    sanitizeConfig,
    loadSavedConfig,
    saveConfig,
    randomConfig,
    computeStats,
    bakeAircraft,
    drawAnimatedOverlays
  };
})(window.Skybirds = window.Skybirds || {});
