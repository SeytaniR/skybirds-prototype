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

  // Exact 4 options per slot across all 7 slots -> 4^7 = 16,384 combinations!
  const MODULES = {
    hull: [
      { id: 'crimson',  name: 'Caça Carmesim',  tag: 'Leve & Ágil',             maxHp: 90,  speed: 20,  turn: 0.40, kbResist: 0.0,  hitbox: 10.5, dmgMult: 1.00, weight: 1.0 },
      { id: 'ironclad', name: 'Blindado Ferro', tag: '+40 HP · Anti-Empurrão',  maxHp: 130, speed: -22, turn: -0.5, kbResist: 0.42, hitbox: 12.0, dmgMult: 1.00, weight: 1.7 },
      { id: 'stealth',  name: 'Sombra Noturna', tag: '+28 Vel · Hitbox Mínima', maxHp: 80,  speed: 28,  turn: 0.65, kbResist: 0.0,  hitbox: 8.2,  dmgMult: 1.00, weight: 0.8 },
      { id: 'royal',    name: 'Couraçado Real', tag: '150 HP · +12% Dano',      maxHp: 150, speed: -18, turn: -0.4, kbResist: 0.30, hitbox: 12.5, dmgMult: 1.12, weight: 1.8 }
    ],
    cabin: [
      { id: 'ace',    name: 'Cabine Ás',         tag: '+15% Cadência',            maxHp: 0,  fireRate: 1.15, poisonResist: 0.0,  speedBonus: 0,   boostRegenBonus: 0.0,  projSpeedMult: 1.00, shockOnHit: false, weight: 0.2 },
      { id: 'dome',   name: 'Domo Blindado',     tag: '+35 HP · -40% Veneno',     maxHp: 35, fireRate: 1.00, poisonResist: 0.40, speedBonus: 0,   boostRegenBonus: 0.0,  projSpeedMult: 1.00, shockOnHit: false, weight: 0.5 },
      { id: 'tesla',  name: 'Cúpula Tesla',      tag: '+10 HP · Choque ao Dano',  maxHp: 10, fireRate: 1.06, poisonResist: 0.15, speedBonus: 4,   boostRegenBonus: 0.08, projSpeedMult: 1.16, shockOnHit: true,  weight: 0.35 },
      { id: 'gunner', name: 'Cabine Artilheiro', tag: '+24% Cadência · +15 HP',   maxHp: 15, fireRate: 1.24, poisonResist: 0.0,  speedBonus: -10, boostRegenBonus: 0.0,  projSpeedMult: 1.05, shockOnHit: false, weight: 0.45 }
    ],
    lift: [
      { id: 'biplane', name: 'Asas Biplano',   tag: 'Equilibrado · Estável', speed: 4,   boost: 10,  minSpd: 90,  turn: 0.45, weight: 0.4 },
      { id: 'delta',   name: 'Asas Delta',     tag: '+42 Vel · +45 Turbo',   speed: 42,  boost: 45,  minSpd: 135, turn: -0.45, weight: 0.5 },
      { id: 'swept',   name: 'Asas Invertidas',tag: '+24 Vel · +Manobra',    speed: 24,  boost: 25,  minSpd: 112, turn: 1.15, weight: 0.45 },
      { id: 'rotors',  name: 'Rotores Duplos', tag: 'Giro Rápido · Paira!',  speed: -26, boost: -20, minSpd: 32,  turn: 2.10, weight: 0.6 }
    ],
    prop: [
      { id: 'propeller', name: 'Hélice Frontal',  tag: 'Turbo Recarga Rápida',     speed: 0,  boost: 0,  boostRegen: 0.34, boostDrain: 0.30, weight: 0.2 },
      { id: 'rockets',   name: 'Foguetes Duplos', tag: '+30 Vel · Rastro Fogo',    speed: 30, boost: 75, boostRegen: 0.22, boostDrain: 0.40, weight: 0.6 },
      { id: 'turbine',   name: 'Turbina a Vapor', tag: '+22 Vel · +52 Turbo',      speed: 22, boost: 52, boostRegen: 0.28, boostDrain: 0.32, weight: 0.45 },
      { id: 'pulse',     name: 'Pulso-Arco',      tag: '+62 Turbo · Rastro Raio',  speed: 16, boost: 62, boostRegen: 0.36, boostDrain: 0.26, weight: 0.5 }
    ],
    front: [
      { id: 'mg',      name: 'Metralhadora x2',  tag: 'Tiro Rápido',          firepower: 28, weight: 0.2 },
      { id: 'cannon',  name: 'Canhão Pesado',    tag: '46 Dano · Explosivo',  firepower: 36, weight: 0.5 },
      { id: 'gatling', name: 'Gatling Rotativa', tag: 'Chuva de Balas',       firepower: 35, weight: 0.55 },
      { id: 'tesla',   name: 'Canhão Tesla',     tag: 'Raio em Cadeia x3',    firepower: 38, weight: 0.5 }
    ],
    side: [
      { id: 'none',      name: 'Nenhuma',        tag: '+15 Vel · Leve',       speed: 15,  firepower: 0,  weight: 0.0 },
      { id: 'wing_guns', name: 'Canhões de Asa', tag: '+2 Tiros em Leque',    speed: -8,  firepower: 22, weight: 0.4 },
      { id: 'missiles',  name: 'Micro-Mísseis',  tag: 'Teleguiados',          speed: -10, firepower: 26, weight: 0.5 },
      { id: 'flamer',    name: 'Lança-Chamas',   tag: 'Fogo Contínuo Curto',  speed: -9,  firepower: 25, weight: 0.45 }
    ],
    rear: [
      { id: 'none',   name: 'Nenhuma',            tag: '+12 Vel · +Manobra',      speed: 12,  turn: 0.35,  maxShield: 0,  firepower: 0,  weight: 0.0 },
      { id: 'turret', name: 'Torreta Auto 360°',  tag: 'Mira Sozinha',            speed: -12, turn: -0.20, maxShield: 0,  firepower: 22, weight: 0.5 },
      { id: 'mines',  name: 'Minas Aéreas',       tag: 'Explode Perseguidores',   speed: -8,  turn: -0.10, maxShield: 0,  firepower: 20, weight: 0.4 },
      { id: 'shield', name: 'Gerador de Escudo',  tag: '+35 Escudo Recarregável', speed: -6,  turn: 0.0,   maxShield: 35, firepower: 8,  weight: 0.45 }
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
    },
    {
      name: 'Espectro Tesla',
      cfg: { hull: 'stealth', cabin: 'tesla', lift: 'swept', prop: 'pulse', front: 'tesla', side: 'missiles', rear: 'shield' }
    },
    {
      name: 'Couraçado Inferno',
      cfg: { hull: 'royal', cabin: 'gunner', lift: 'delta', prop: 'turbine', front: 'gatling', side: 'flamer', rear: 'turret' }
    }
  ];

  // Calibrated per-hull socket coordinates in 192x192 baked space (0,0 = center, nose faces UP / -Y)
  const HULL_SOCKETS = {
    crimson: {
      hullSize: 112, cabY: -10, cabSize: 47,
      wingY: -8, sideX: 40, frontY: -56,
      propY: -52, rearPropY: 24, rearY: 24,
      rotorScale: 176, rotorX: 64.3,
      rocketX: 20, rocketY: 56, pulseX: 22.7, pulseY: 54, turbineY: 58
    },
    ironclad: {
      hullSize: 112, cabY: -7.5, cabSize: 48,
      wingY: -7, sideX: 44, frontY: -56,
      propY: -49, rearPropY: 26, rearY: 26,
      rotorScale: 176, rotorX: 64.3,
      rocketX: 20, rocketY: 60, pulseX: 22.7, pulseY: 56, turbineY: 60
    },
    stealth: {
      hullSize: 114, cabY: -7, cabSize: 46,
      wingY: -6, sideX: 44, frontY: -55,
      propY: -50, rearPropY: 24, rearY: 24,
      rotorScale: 176, rotorX: 64.3,
      rocketX: 20, rocketY: 56, pulseX: 22.7, pulseY: 54, turbineY: 58
    },
    royal: {
      hullSize: 116, cabY: -6.5, cabSize: 49,
      wingY: -7, sideX: 50, frontY: -56,
      propY: -50, rearPropY: 28, rearY: 26,
      rotorScale: 186, rotorX: 68.0,
      rocketX: 21, rocketY: 60, pulseX: 23.0, pulseY: 56, turbineY: 60
    }
  };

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
    // Default to flashy showcase build (Espectro Tesla or Interceptor)
    return sanitizeConfig(PRESETS[3].cfg);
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
    const maxShield = rear.maxShield || 0;
    const cruiseSpeed = clamp(190 + hull.speed + (cabin.speedBonus || 0) + lift.speed + prop.speed + side.speed + rear.speed, 130, 325);
    const boostSpeed = clamp(370 + lift.boost + prop.boost + hull.speed * 0.5, 290, 520);
    const minSpeed = lift.minSpd;
    const turnRate = clamp(3.55 + hull.turn + lift.turn + rear.turn, 2.3, 6.5);
    const fireRateMult = cabin.fireRate;
    const dmgMult = hull.dmgMult || 1.0;
    const projSpeedMult = cabin.projSpeedMult || 1.0;
    const hitboxRadius = hull.hitbox || 10.5;
    const poisonResist = cabin.poisonResist;
    const kbResist = hull.kbResist;
    const shockOnHit = !!cabin.shockOnHit;
    const boostDrain = prop.boostDrain;
    const boostRegen = prop.boostRegen + (cabin.boostRegenBonus || 0);

    const firepowerRaw = ((front.firepower * fireRateMult) + side.firepower + rear.firepower) * dmgMult;

    return {
      cfg,
      totalWeight,
      maxHp,
      maxShield,
      cruiseSpeed,
      boostSpeed,
      minSpeed,
      turnRate,
      fireRateMult,
      dmgMult,
      projSpeedMult,
      hitboxRadius,
      poisonResist,
      kbResist,
      shockOnHit,
      boostDrain,
      boostRegen,
      // Normalized 0..100 HUD bars
      speedPct: clamp(Math.round(((cruiseSpeed - 125) / 185) * 100), 12, 100),
      maneuverPct: clamp(Math.round(((turnRate - 2.1) / 4.1) * 100), 12, 100),
      armorPct: clamp(Math.round((((maxHp + maxShield * 0.9) - 70) / 135) * 100), 15, 100),
      firepowerPct: clamp(Math.round((firepowerRaw / 102) * 100), 18, 100)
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

    const sk = HULL_SOCKETS[cfg.hull] || HULL_SOCKETS.crimson;

    function drawPart(key, dx, dy, dw, dh) {
      if (!sprites || !sprites.isReady(key)) return false;
      const img = sprites.images[key];
      ctx.drawImage(img, cx + dx - dw * 0.5, cy + dy - dh * 0.5, dw, dh);
      return true;
    }

    // Layer 1: Rear Propulsor (tucked slightly beneath hull & wings)
    if (cfg.prop === 'rockets') {
      drawPart('mod_prop_rockets', 0, sk.rearPropY, 86, 84);
    } else if (cfg.prop === 'turbine') {
      drawPart('mod_prop_turbine', 0, sk.rearPropY + 8, 72, 72);
    } else if (cfg.prop === 'pulse') {
      drawPart('mod_prop_pulse', 0, sk.rearPropY + 2, 86, 78);
    }

    // Layer 2: Lift (Wings or Twin Rotor Struts)
    const wy = sk.wingY;
    const biplaneW = cfg.hull === 'royal' ? 184 : 178;
    if (cfg.lift === 'biplane') {
      drawPart('mod_lift_biplane', 0, wy, biplaneW, 118);
    } else if (cfg.lift === 'delta') {
      drawPart('mod_lift_delta', 0, wy + 5, 176, 116);
    } else if (cfg.lift === 'swept') {
      drawPart('mod_lift_swept', 0, wy - 4, 178, 118);
    } else if (cfg.lift === 'rotors') {
      drawPart('mod_lift_rotors', 0, wy + 2, sk.rotorScale, 116);
    }

    // Layer 3: Side Weapon Pods (mirrored cleanly on wing mounts)
    const sideOffsetX = sk.sideX;
    const sideOffsetY = wy + (cfg.lift === 'delta' ? 2 : (cfg.lift === 'swept' ? -4 : 0));
    if (cfg.side === 'missiles') {
      drawPart('mod_wpn_side_pod', -sideOffsetX, sideOffsetY, 38, 38);
      drawPart('mod_wpn_side_pod', sideOffsetX, sideOffsetY, 38, 38);
    } else if (cfg.side === 'wing_guns') {
      drawPart('mod_wpn_mg', -sideOffsetX, sideOffsetY - 2, 34, 34);
      drawPart('mod_wpn_mg', sideOffsetX, sideOffsetY - 2, 34, 34);
    } else if (cfg.side === 'flamer') {
      drawPart('mod_wpn_flamer', -sideOffsetX, sideOffsetY - 2, 36, 36);
      drawPart('mod_wpn_flamer', sideOffsetX, sideOffsetY - 2, 36, 36);
    }

    // Layer 4: Front Nose Weapon
    const fy = sk.frontY;
    if (cfg.front === 'mg') {
      drawPart('mod_wpn_mg', 0, fy, 36, 36);
    } else if (cfg.front === 'cannon') {
      drawPart('mod_wpn_cannon', 0, fy - 3, 44, 44);
    } else if (cfg.front === 'gatling') {
      drawPart('mod_wpn_gatling', 0, fy - 4, 44, 46);
    } else if (cfg.front === 'tesla') {
      drawPart('mod_wpn_tesla', 0, fy - 3, 42, 44);
    }

    // Layer 5: Central Fuselage Hull
    drawPart('mod_hull_' + cfg.hull, 0, 0, sk.hullSize, sk.hullSize);

    // Layer 6: Cabin mounted snugly onto the brass cockpit ring!
    const cabSz = sk.cabSize + (cfg.cabin === 'dome' ? 2 : 0);
    drawPart('mod_cabin_' + cfg.cabin, 0, sk.cabY, cabSz, cabSz);

    // Layer 7: Static tail shield generator if selected
    if (cfg.rear === 'shield') {
      drawPart('mod_wpn_shield_gen', 0, sk.rearY + 2, 38, 38);
    }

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

    const sockets = {
      propY: sk.propY,
      rotorY: wy + 2,
      rotorX: sk.rotorX,
      turretY: sk.rearY,
      rocketY: sk.rocketY,
      rocketX: sk.rocketX,
      pulseY: sk.pulseY,
      pulseX: sk.pulseX,
      turbineY: sk.turbineY,
      sideX: sideOffsetX,
      sideY: sideOffsetY,
      cabY: sk.cabY
    };

    return { canvas, shadowCanvas, sockets, size };
  }

  /**
   * Draw live animated modular overlays (propeller blur, spinning twin rotors,
   * rocket/turbine/pulse flames, 360° rotating rear defense turret, and shield bubble)
   * in aircraft-local space (0,0 = center, nose faces UP / -Y).
   */
  function drawAnimatedOverlays(ctx, cfg, sprites, sockets, scaleFactor, time, boostHeat, turretLocalAngle, shieldRatio) {
    const s = scaleFactor;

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

    // 1b. Central pressurized steam-jet cone (prop === 'turbine')
    if (cfg.prop === 'turbine') {
      const flen = (22 + boostHeat * 34 + Math.sin(time * 66) * 5) * s;
      const fw = (11 + boostHeat * 5) * s;
      const ty = sockets.turbineY * s;
      ctx.fillStyle = 'rgba(72, 224, 255, ' + (0.55 + boostHeat * 0.35).toFixed(3) + ')';
      ctx.beginPath();
      ctx.moveTo(-fw, ty);
      ctx.lineTo(0, ty + flen);
      ctx.lineTo(fw, ty);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(235, 252, 255, 0.92)';
      ctx.beginPath();
      ctx.moveTo(-fw * 0.52, ty);
      ctx.lineTo(0, ty + flen * 0.66);
      ctx.lineTo(fw * 0.52, ty);
      ctx.closePath();
      ctx.fill();
    }

    // 1c. Twin electromagnetic arc-pulse plasma exhaust (prop === 'pulse')
    if (cfg.prop === 'pulse') {
      const flen = (18 + boostHeat * 32 + Math.sin(time * 74) * 5) * s;
      const fw = (8 + boostHeat * 4.5) * s;
      for (const side of [-1, 1]) {
        const px = side * sockets.pulseX * s;
        const py = sockets.pulseY * s;
        ctx.fillStyle = 'rgba(56, 218, 255, ' + (0.62 + boostHeat * 0.34).toFixed(3) + ')';
        ctx.beginPath();
        ctx.moveTo(px - fw, py);
        ctx.lineTo(px, py + flen);
        ctx.lineTo(px + fw, py);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(232, 252, 255, 0.94)';
        ctx.beginPath();
        ctx.moveTo(px - fw * 0.45, py);
        ctx.lineTo(px, py + flen * 0.60);
        ctx.lineTo(px + fw * 0.45, py);
        ctx.closePath();
        ctx.fill();

        // Pulsing ring wave
        const ringOff = ((time * 95 + (side === 1 ? 10 : 0)) % 24) * s;
        ctx.strokeStyle = 'rgba(130, 244, 255, ' + (0.65 * (1 - ringOff / (24 * s))).toFixed(3) + ')';
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath();
        ctx.ellipse(px, py + ringOff, 7.5 * s, 2.5 * s, 0, 0, Math.PI * 2);
        ctx.stroke();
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

        ctx.fillStyle = 'rgba(246, 232, 184, 0.22)';
        ctx.strokeStyle = 'rgba(255, 242, 194, 0.55)';
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath();
        ctx.arc(0, 0, rRad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.rotate(time * (side === -1 ? 19 : -19));
        ctx.fillStyle = 'rgba(54, 44, 34, 0.62)';
        for (let b = 0; b < 3; b++) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.fillRect(-2.5 * s, 0, 5.0 * s, rRad * 0.96);
        }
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

    // 5. Live pulsing cyan energy shield bubble (rear === 'shield')
    if (cfg.rear === 'shield' && shieldRatio > 0.02) {
      const sr = Math.min(1, shieldRatio);
      const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
      const rad = (76 + pulse * 3) * s;
      ctx.save();
      ctx.strokeStyle = 'rgba(86, 232, 255, ' + ((0.38 + pulse * 0.25) * sr).toFixed(3) + ')';
      ctx.fillStyle = 'rgba(64, 214, 255, ' + (0.09 * sr).toFixed(3) + ')';
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Rotating highlight arc
      ctx.strokeStyle = 'rgba(218, 252, 255, ' + (0.62 * sr).toFixed(3) + ')';
      ctx.lineWidth = 2.0 * s;
      ctx.beginPath();
      ctx.arc(0, 0, rad, time * 2.2, time * 2.2 + 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, rad, time * 2.2 + Math.PI, time * 2.2 + Math.PI + 0.9);
      ctx.stroke();
      ctx.restore();
    }
  }

  SB.Modular = {
    SLOT_ORDER,
    SLOT_LABELS,
    MODULES,
    PRESETS,
    HULL_SOCKETS,
    sanitizeConfig,
    loadSavedConfig,
    saveConfig,
    randomConfig,
    computeStats,
    bakeAircraft,
    drawAnimatedOverlays
  };
})(window.Skybirds = window.Skybirds || {});
