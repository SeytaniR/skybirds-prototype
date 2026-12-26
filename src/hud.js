(function (SB) {
  'use strict';

  const { CHUNK_SIZE } = SB.World;

  /**
   * High-performance HUD:
   * - Circular minimap radar draws ALREADY-CACHED terrain chunks (ZERO per-frame noise sampling!)
   * - Shows Crab Boss red diamond marker on radar (clamped to rim when outside radar range)
   * - Boss HP bar + active ability telegraph pill
   * - Player HP bar + live FPS counter
   * - Victory / Defeat modal with instant Retry & Free Mode
   */
  class HUD {
    constructor(world, callbacks) {
      this.world = world;
      this.callbacks = callbacks || {};
      this.hidden = false;

      this.root = document.getElementById('hud-root');
      this.minimapCanvas = document.getElementById('minimap-canvas');
      this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;
      this.coordsEl = document.getElementById('hud-coords');
      this.seedEl = document.getElementById('hud-seed');
      this.speedEl = document.getElementById('hud-speed');
      this.fpsEl = document.getElementById('hud-fps');

      this.playerHpNum = document.getElementById('player-hp-num');
      this.playerHpFill = document.getElementById('player-hp-fill');
      this.playerShieldOuter = document.getElementById('player-shield-outer');
      this.playerShieldFill = document.getElementById('player-shield-fill');
      this.poisonPill = document.getElementById('poison-pill');

      this.bossHud = document.getElementById('boss-hud');
      this.bossName = document.getElementById('boss-name');
      this.bossHpText = document.getElementById('boss-hp-text');
      this.bossHpFill = document.getElementById('boss-hp-fill');
      this.bossStatePill = document.getElementById('boss-state-pill');

      this.bannerEl = document.getElementById('biome-banner');
      this.bannerName = document.getElementById('biome-name');
      this.bannerSub = document.getElementById('biome-sub');
      this.bannerTimer = 0;

      this.welcomeEl = document.getElementById('welcome-toast');
      this.boostFill = document.getElementById('boost-fill');
      this.boostBtn = document.getElementById('btn-boost');
      this.fireBtn = document.getElementById('btn-fire');

      this.btnCombat = document.getElementById('btn-combat');
      this.btnHangar = document.getElementById('btn-hangar');
      this.btnWeather = document.getElementById('btn-weather');
      this.weatherPill = document.getElementById('weather-pill');
      this.btnAudio = document.getElementById('btn-audio');
      this.btnSteer = document.getElementById('btn-steer');
      this.btnZoom = document.getElementById('btn-zoom');
      this.btnSeed = document.getElementById('btn-seed');
      this.btnHide = document.getElementById('btn-hide');
      this.btnShowFab = document.getElementById('btn-show-hud');

      this.hangarModal = document.getElementById('hangar-modal');
      this.hangarPreview = document.getElementById('hangar-preview');
      this.hangarPreviewCtx = this.hangarPreview ? this.hangarPreview.getContext('2d') : null;
      this.hangarPresetsEl = document.getElementById('hangar-presets');
      this.hangarSlotsEl = document.getElementById('hangar-slots');
      this.hangarWeightBadge = document.getElementById('hangar-weight-badge');
      this.btnHangarClose = document.getElementById('btn-hangar-close');
      this.btnHangarFly = document.getElementById('btn-hangar-fly');
      this.hstatSpd = document.getElementById('hstat-spd');
      this.hstatSpdVal = document.getElementById('hstat-spd-val');
      this.hstatMan = document.getElementById('hstat-man');
      this.hstatManVal = document.getElementById('hstat-man-val');
      this.hstatArm = document.getElementById('hstat-arm');
      this.hstatArmVal = document.getElementById('hstat-arm-val');
      this.hstatFir = document.getElementById('hstat-fir');
      this.hstatFirVal = document.getElementById('hstat-fir-val');

      this.hangarOpen = false;
      this.draftConfig = null;
      this.draftBaked = null;
      this._hangarSpriteCount = -1;
      this._slotChipMap = {};

      this.resultModal = document.getElementById('result-modal');
      this.resultTitle = document.getElementById('result-title');
      this.resultSub = document.getElementById('result-sub');
      this.btnRetry = document.getElementById('btn-retry');
      this.btnFreeMode = document.getElementById('btn-freemode');

      this.currentBiomeId = null;
      this.mapTimer = 0;
      this.lastHp = -1;
      this.lastBossHp = -1;
      this.lastBossState = '';
      this.lastWeatherText = '';

      this._bindButtons();
      this._initHangar();
    }

    _bindButtons() {
      if (this.btnHangar) {
        this.btnHangar.addEventListener('click', () => this.openHangar());
      }
      if (this.btnHangarClose) {
        this.btnHangarClose.addEventListener('click', () => this.closeHangar());
      }
      if (this.btnHangarFly) {
        this.btnHangarFly.addEventListener('click', () => {
          if (this.draftConfig && this.callbacks.onApplyBuild) {
            this.callbacks.onApplyBuild(this.draftConfig);
          }
          this.closeHangar();
        });
      }
      if (this.btnCombat) {
        this.btnCombat.addEventListener('click', () => {
          if (this.callbacks.onToggleCombat) {
            const info = this.callbacks.onToggleCombat();
            this.setCombatModeUI(info.label, info.cls);
          }
        });
      }
      if (this.btnWeather) {
        this.btnWeather.addEventListener('click', () => {
          if (this.callbacks.onCycleWeather) {
            const info = this.callbacks.onCycleWeather();
            this.setWeatherButton(info.label, info.isRad);
          }
        });
      }
      if (this.btnAudio) {
        this.btnAudio.addEventListener('click', () => {
          const on = this.callbacks.onToggleAudio ? this.callbacks.onToggleAudio() : false;
          this.setAudioLabel(on);
        });
      }
      if (this.btnSteer) {
        this.btnSteer.addEventListener('click', () => {
          const mode = this.callbacks.onToggleSteer ? this.callbacks.onToggleSteer() : 'keys';
          this.btnSteer.textContent = mode === 'mouse' ? 'Mouse' : 'Teclado/Toque';
          this.btnSteer.classList.toggle('active', mode === 'mouse');
        });
      }
      if (this.btnZoom) {
        this.btnZoom.addEventListener('click', () => {
          const z = this.callbacks.onCycleZoom ? this.callbacks.onCycleZoom() : 1;
          this.btnZoom.textContent = Math.round(z * 100) + '%';
        });
      }
      if (this.btnSeed) {
        this.btnSeed.addEventListener('click', () => {
          if (this.callbacks.onNewSeed) this.callbacks.onNewSeed();
        });
      }
      if (this.btnHide) {
        this.btnHide.addEventListener('click', () => this.toggleHidden());
      }
      if (this.btnShowFab) {
        this.btnShowFab.addEventListener('click', () => this.toggleHidden());
      }
      if (this.fireBtn) {
        this.fireBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (this.callbacks.onToggleAutoFire) {
            const on = this.callbacks.onToggleAutoFire();
            this.setAutoFireLabel(on);
          }
        });
      }
      if (this.boostBtn) {
        const down = (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.boostBtn.classList.add('pressed');
          if (this.callbacks.onBoostChange) this.callbacks.onBoostChange(true);
        };
        const up = (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.boostBtn.classList.remove('pressed');
          if (this.callbacks.onBoostChange) this.callbacks.onBoostChange(false);
        };
        this.boostBtn.addEventListener('pointerdown', down);
        this.boostBtn.addEventListener('pointerup', up);
        this.boostBtn.addEventListener('pointerleave', up);
        this.boostBtn.addEventListener('pointercancel', up);
      }
      if (this.btnRetry) {
        this.btnRetry.addEventListener('click', () => {
          this.hideResult();
          if (this.callbacks.onRetry) this.callbacks.onRetry();
        });
      }
      if (this.btnFreeMode) {
        this.btnFreeMode.addEventListener('click', () => {
          this.hideResult();
          if (this.callbacks.onFreeMode) this.callbacks.onFreeMode();
        });
      }
    }

    _initHangar() {
      if (!SB.Modular || !this.hangarSlotsEl || !this.hangarPresetsEl) return;
      const { SLOT_ORDER, SLOT_LABELS, MODULES, PRESETS, randomConfig } = SB.Modular;

      // Preset pills + randomizer
      this.hangarPresetsEl.innerHTML = '';
      PRESETS.forEach((preset) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'hangar-preset-btn';
        btn.textContent = preset.name;
        btn.addEventListener('click', () => {
          this.draftConfig = Object.assign({}, preset.cfg);
          this._refreshHangarDraft();
        });
        this.hangarPresetsEl.appendChild(btn);
      });
      const randBtn = document.createElement('button');
      randBtn.type = 'button';
      randBtn.className = 'hangar-preset-btn random';
      randBtn.textContent = 'Aleatório';
      randBtn.addEventListener('click', () => {
        this.draftConfig = randomConfig();
        this._refreshHangarDraft();
      });
      this.hangarPresetsEl.appendChild(randBtn);

      // Build all 7 slot chip groups
      this.hangarSlotsEl.innerHTML = '';
      this._slotChipMap = {};
      SLOT_ORDER.forEach((slot) => {
        const group = document.createElement('div');
        group.className = 'hslot-group';
        const lbl = document.createElement('div');
        lbl.className = 'hslot-label';
        lbl.textContent = SLOT_LABELS[slot] || slot;
        group.appendChild(lbl);

        const chipsWrap = document.createElement('div');
        chipsWrap.className = 'hslot-chips';
        this._slotChipMap[slot] = {};

        (MODULES[slot] || []).forEach((mod) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'hchip';
          chip.innerHTML = '<span class="hchip-name"></span><span class="hchip-tag"></span>';
          chip.querySelector('.hchip-name').textContent = mod.name;
          chip.querySelector('.hchip-tag').textContent = mod.tag;
          chip.addEventListener('click', () => {
            if (!this.draftConfig) return;
            this.draftConfig[slot] = mod.id;
            this._refreshHangarDraft();
          });
          chipsWrap.appendChild(chip);
          this._slotChipMap[slot][mod.id] = chip;
        });

        group.appendChild(chipsWrap);
        this.hangarSlotsEl.appendChild(group);
      });
    }

    openHangar() {
      if (!this.hangarModal || !SB.Modular) return;
      const cur = this.callbacks.getBuildConfig ? this.callbacks.getBuildConfig() : null;
      this.draftConfig = SB.Modular.sanitizeConfig(cur || SB.Modular.loadSavedConfig());
      this._refreshHangarDraft();
      this.hangarOpen = true;
      this.hangarModal.classList.add('visible');
      if (this.callbacks.onHangarToggle) this.callbacks.onHangarToggle(true);
    }

    closeHangar() {
      if (!this.hangarModal) return;
      this.hangarOpen = false;
      this.hangarModal.classList.remove('visible');
      if (this.callbacks.onHangarToggle) this.callbacks.onHangarToggle(false);
    }

    _refreshHangarDraft() {
      if (!SB.Modular || !this.draftConfig) return;
      const stats = SB.Modular.computeStats(this.draftConfig);
      this.draftConfig = stats.cfg;

      // Update selected chip highlights
      SB.Modular.SLOT_ORDER.forEach((slot) => {
        const map = this._slotChipMap[slot] || {};
        Object.keys(map).forEach((id) => {
          map[id].classList.toggle('selected', id === this.draftConfig[slot]);
        });
      });

      // Update stat bars
      if (this.hstatSpd) this.hstatSpd.style.width = stats.speedPct + '%';
      if (this.hstatSpdVal) this.hstatSpdVal.textContent = Math.round(stats.cruiseSpeed * 0.62);
      if (this.hstatMan) this.hstatMan.style.width = stats.maneuverPct + '%';
      if (this.hstatManVal) this.hstatManVal.textContent = stats.turnRate.toFixed(1);
      if (this.hstatArm) this.hstatArm.style.width = stats.armorPct + '%';
      if (this.hstatArmVal) this.hstatArmVal.textContent = stats.maxHp;
      if (this.hstatFir) this.hstatFir.style.width = stats.firepowerPct + '%';
      if (this.hstatFirVal) this.hstatFirVal.textContent = stats.firepowerPct;
      if (this.hangarWeightBadge) {
        this.hangarWeightBadge.textContent = 'PESO ' + stats.totalWeight.toFixed(1) + 't';
      }

      const sprites = this.callbacks.getSprites ? this.callbacks.getSprites() : null;
      this.draftBaked = SB.Modular.bakeAircraft(this.draftConfig, sprites);
      this._hangarSpriteCount = sprites ? sprites.loadedCount : 0;
    }

    renderHangarPreview(time) {
      if (!this.hangarOpen || !this.hangarPreviewCtx || !SB.Modular || !this.draftConfig) return;
      const sprites = this.callbacks.getSprites ? this.callbacks.getSprites() : null;
      if (!this.draftBaked || (sprites && sprites.loadedCount !== this._hangarSpriteCount)) {
        this.draftBaked = SB.Modular.bakeAircraft(this.draftConfig, sprites);
        this._hangarSpriteCount = sprites ? sprites.loadedCount : 0;
      }

      const ctx = this.hangarPreviewCtx;
      const w = this.hangarPreview.width;
      const h = this.hangarPreview.height;
      ctx.clearRect(0, 0, w, h);

      // Subtle animated blueprint radar rings & moving clouds behind aircraft
      ctx.save();
      ctx.strokeStyle = 'rgba(220, 200, 148, 0.16)';
      ctx.lineWidth = 1;
      for (const r of [42, 72, 96]) {
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.5, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 6);
      ctx.lineTo(w * 0.5, h - 6);
      ctx.moveTo(6, h * 0.5);
      ctx.lineTo(w - 6, h * 0.5);
      ctx.stroke();

      // Gentle scrolling wind streaks
      ctx.strokeStyle = 'rgba(235, 246, 255, 0.18)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) {
        const lx = 18 + ((i * 37) % (w - 36));
        const ly = ((time * 130 + i * 54) % (h + 40)) - 20;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, ly + 18);
        ctx.stroke();
      }

      const bobX = Math.sin(time * 1.4) * 3.5;
      const bobY = Math.cos(time * 1.8) * 3.0;
      const drawSize = 158;

      // Soft shadow beneath preview aircraft
      ctx.save();
      ctx.translate(w * 0.5 + bobX + 12, h * 0.5 + bobY + 15);
      ctx.globalAlpha = 0.30;
      ctx.drawImage(this.draftBaked.shadowCanvas, -drawSize * 0.45, -drawSize * 0.45, drawSize * 0.9, drawSize * 0.9);
      ctx.restore();

      // Main baked preview + live spinning overlays + sweeping turret!
      ctx.save();
      ctx.translate(w * 0.5 + bobX, h * 0.5 + bobY);
      ctx.rotate(Math.sin(time * 0.9) * 0.08);
      ctx.drawImage(this.draftBaked.canvas, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
      const boostSim = (this.draftConfig.prop === 'rockets' || this.draftConfig.prop === 'turbine' || this.draftConfig.prop === 'pulse')
        ? (0.45 + 0.35 * Math.sin(time * 3.2))
        : 0.15;
      const turretSweep = Math.PI + Math.sin(time * 1.6) * 1.35;
      const shieldPreview = this.draftConfig.rear === 'shield' ? 1.0 : 0.0;
      SB.Modular.drawAnimatedOverlays(
        ctx,
        this.draftConfig,
        sprites,
        this.draftBaked.sockets,
        drawSize / 192,
        time,
        boostSim,
        turretSweep,
        shieldPreview
      );
      ctx.restore();
      ctx.restore();
    }

    setCombatModeUI(label, cls) {
      if (!this.btnCombat) return;
      this.btnCombat.textContent = label;
      this.btnCombat.classList.remove('combat-on', 'cent-on');
      if (cls) this.btnCombat.classList.add(cls);
      this.lastBossHp = -1;
      this.lastBossState = '';
    }

    setWeatherButton(label, isRad) {
      if (!this.btnWeather) return;
      this.btnWeather.textContent = label;
      this.btnWeather.classList.toggle('rad-on', !!isRad);
    }

    setAudioLabel(on) {
      if (!this.btnAudio) return;
      this.btnAudio.textContent = on ? 'Som: ON' : 'Som: OFF';
      this.btnAudio.classList.toggle('active', on);
    }

    setAutoFireLabel(on) {
      if (!this.fireBtn) return;
      this.fireBtn.innerHTML = on ? 'TIRO<br>AUTO' : 'TIRO<br>MANUAL';
      this.fireBtn.classList.toggle('active', on);
    }

    setZoomLabel(z) {
      if (this.btnZoom) this.btnZoom.textContent = Math.round(z * 100) + '%';
    }

    setSeedLabel(seed) {
      if (this.seedEl) this.seedEl.textContent = 'SEED ' + seed;
    }

    dismissWelcome() {
      if (this.welcomeEl && !this.welcomeEl.classList.contains('hidden')) {
        this.welcomeEl.classList.add('hidden');
      }
    }

    toggleHidden() {
      this.hidden = !this.hidden;
      if (this.root) this.root.classList.toggle('hud-hidden', this.hidden);
      if (this.btnShowFab) this.btnShowFab.classList.toggle('visible', this.hidden);
    }

    showBiome(biome, isInitial) {
      if (!this.bannerEl || !biome) return;
      this.bannerName.textContent = biome.name;
      this.bannerName.style.color = biome.accent;
      this.bannerSub.textContent = biome.subtitle;
      this.bannerEl.classList.add('show');
      this.bannerTimer = isInitial ? 3.2 : 2.8;
    }

    showResult(victory, customSub) {
      if (!this.resultModal) return;
      this.resultTitle.textContent = victory ? 'VITÓRIA!' : 'ABATIDO!';
      this.resultTitle.classList.toggle('defeat', !victory);
      this.resultSub.textContent = customSub || (victory
        ? 'A ameaça foi destruída nos céus do arquipélago!'
        : 'O Albatroz Mk.I foi abatido nos céus do arquipélago!');
      this.resultModal.classList.add('visible');
    }

    hideResult() {
      if (this.resultModal) this.resultModal.classList.remove('visible');
    }

    update(dt, aircraft, primaryBoss, allBosses, biome, fps, weatherBadge, kamikaze, ground) {
      if (weatherBadge && this.weatherPill && weatherBadge.text !== this.lastWeatherText) {
        this.lastWeatherText = weatherBadge.text;
        this.weatherPill.textContent = weatherBadge.text;
        this.weatherPill.classList.toggle('rad', !!weatherBadge.isRad);
      }

      if (biome && biome.id !== this.currentBiomeId) {
        const isFirst = this.currentBiomeId === null;
        this.currentBiomeId = biome.id;
        if (!isFirst || (!primaryBoss && !(kamikaze && kamikaze.active) && !(ground && ground.active))) {
          this.showBiome(biome, isFirst);
        }
        if (!isFirst && this.callbacks.onBiomeChange) {
          this.callbacks.onBiomeChange(biome);
        }
      }

      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0 && this.bannerEl) {
          this.bannerEl.classList.remove('show');
        }
      }

      if (this.coordsEl) {
        this.coordsEl.textContent = Math.round(aircraft.x / 10) + 'E ' + Math.round(-aircraft.y / 10) + 'N';
      }
      if (this.speedEl) {
        this.speedEl.textContent = Math.round(aircraft.speed * 0.62) + ' kt';
      }
      if (this.fpsEl && typeof fps === 'number') {
        this.fpsEl.textContent = Math.round(fps) + ' FPS';
        this.fpsEl.style.color = fps >= 50 ? '#8fe898' : fps >= 35 ? '#ffd466' : '#ff7b66';
      }

      // Player HP + Shield bar & poison status pill
      const poisoned = aircraft.poisonTimer > 0;
      const pHp = Math.ceil(aircraft.hp);
      const pShd = Math.ceil(aircraft.shield || 0);
      const mShd = aircraft.maxShield || 0;
      if (pHp !== this.lastHp || pShd !== this.lastShield || mShd !== this.lastMaxShield || poisoned) {
        this.lastHp = pHp;
        this.lastShield = pShd;
        this.lastMaxShield = mShd;
        if (this.playerHpNum) {
          this.playerHpNum.textContent = mShd > 0
            ? (pHp + '/' + aircraft.maxHp + ' +' + pShd)
            : (pHp + '/' + aircraft.maxHp);
        }
        if (this.playerHpFill) {
          const pct = Math.max(0, (aircraft.hp / aircraft.maxHp) * 100);
          this.playerHpFill.style.width = pct + '%';
          this.playerHpFill.classList.toggle('poisoned', poisoned);
          this.playerHpFill.classList.toggle('low', !poisoned && pct <= 35);
        }
        if (this.playerShieldOuter && this.playerShieldFill) {
          this.playerShieldOuter.classList.toggle('visible', mShd > 0);
          if (mShd > 0) {
            this.playerShieldFill.style.width = Math.max(0, (pShd / mShd) * 100) + '%';
          }
        }
      }
      if (this.poisonPill) {
        this.poisonPill.classList.toggle('visible', poisoned);
        if (poisoned) {
          this.poisonPill.textContent = 'ENVENENADO ' + Math.ceil(aircraft.poisonTimer) + 's';
        }
      }

      // Primary Boss HP bar OR Kamikaze Squad OR Ground AA Turrets counter bar
      if (this.bossHud) {
        const showBoss = primaryBoss && primaryBoss.active && !primaryBoss.defeated;
        const showDronesOnly = !showBoss && kamikaze && kamikaze.active;
        const showGroundOnly = !showBoss && !showDronesOnly && ground && ground.active;
        this.bossHud.classList.toggle('visible', !!(showBoss || showDronesOnly || showGroundOnly));

        if (showBoss) {
          if (this.bossName && this.bossName.textContent !== primaryBoss.name) {
            this.bossName.textContent = primaryBoss.name;
            this.bossName.style.color = primaryBoss.id === 'centipede' ? '#a4ff66' : '#f6c46d';
            this.lastBossHp = -1;
            this.lastBossState = '';
          }
          const bHp = Math.ceil(primaryBoss.hp);
          if (bHp !== this.lastBossHp) {
            this.lastBossHp = bHp;
            if (this.bossHpText) this.bossHpText.textContent = bHp + '/' + primaryBoss.maxHp;
            if (this.bossHpFill) {
              this.bossHpFill.style.width = Math.max(0, (primaryBoss.hp / primaryBoss.maxHp) * 100) + '%';
              this.bossHpFill.style.background = primaryBoss.id === 'centipede'
                ? 'linear-gradient(90deg, #2d7a22, #78e83c, #c8ff66)'
                : 'linear-gradient(90deg, #8a2c26, #df6b32, #f5b951)';
            }
          }
          const st = primaryBoss.getStateLabel();
          if (st.text !== this.lastBossState && this.bossStatePill) {
            this.lastBossState = st.text;
            this.bossStatePill.textContent = st.text;
            this.bossStatePill.classList.toggle('danger', st.danger);
          }
        } else if (showDronesOnly) {
          if (this.bossName && this.bossName.textContent !== 'DRONES KAMIKAZE') {
            this.bossName.textContent = 'DRONES KAMIKAZE';
            this.bossName.style.color = '#ff9a4a';
          }
          const count = kamikaze.drones.length;
          if (this.bossHpText) {
            this.bossHpText.textContent = count + ' ATIVOS · ' + kamikaze.explodedCount + ' BOOM';
          }
          if (this.bossHpFill) {
            const pct = Math.min(100, Math.round((count / Math.max(1, kamikaze.maxActive)) * 100));
            this.bossHpFill.style.width = pct + '%';
            this.bossHpFill.style.background = 'linear-gradient(90deg, #a8281c, #f06e28, #ffd25e)';
          }
          if (this.bossStatePill) {
            const hasLaunch = kamikaze.drones.some((d) => d.state === 'LAUNCH' || d.state === 'PREPARE');
            const label = hasLaunch ? 'DESVIE DA CURVA E DA ÁREA!' : 'APROXIMANDO...';
            if (label !== this.lastBossState) {
              this.lastBossState = label;
              this.bossStatePill.textContent = label;
              this.bossStatePill.classList.toggle('danger', hasLaunch);
            }
          }
        } else if (showGroundOnly) {
          if (this.bossName && this.bossName.textContent !== 'TORRES ANTIAÉREAS') {
            this.bossName.textContent = 'TORRES ANTIAÉREAS';
            this.bossName.style.color = '#ffd064';
          }
          const count = ground.turrets.length;
          if (this.bossHpText) {
            this.bossHpText.textContent = count + ' ATIVAS · ' + ground.destroyedCount + ' BOOM';
          }
          if (this.bossHpFill) {
            const pct = Math.min(100, Math.round((count / Math.max(1, ground.maxActive)) * 100));
            this.bossHpFill.style.width = pct + '%';
            this.bossHpFill.style.background = 'linear-gradient(90deg, #7a6220, #d8962e, #ffd864)';
          }
          if (this.bossStatePill) {
            const rising = ground.flakShells.length > 0;
            const label = rising ? 'TIRO SUBINDO — DESVIE!' : 'PASSE POR CIMA PARA BOMBARDEAR!';
            if (label !== this.lastBossState) {
              this.lastBossState = label;
              this.bossStatePill.textContent = label;
              this.bossStatePill.classList.toggle('danger', rising);
            }
          }
        }
      }

      if (this.boostFill) {
        this.boostFill.style.width = Math.round(aircraft.boostFuel * 100) + '%';
        this.boostFill.classList.toggle('boosting', aircraft.boosting);
      }

      this.mapTimer += dt;
      if (this.mapTimer >= 0.16 && this.minimapCtx && !this.hidden) {
        this.mapTimer = 0;
        this._renderMinimap(aircraft, allBosses || [], kamikaze, ground);
      }
    }

    _renderMinimap(aircraft, allBosses, kamikaze, ground) {
      const mctx = this.minimapCtx;
      const w = this.minimapCanvas.width;
      const h = this.minimapCanvas.height;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const span = 2400;
      const scale = w / span;

      mctx.clearRect(0, 0, w, h);
      mctx.save();
      mctx.beginPath();
      mctx.arc(cx, cy, cx, 0, Math.PI * 2);
      mctx.clip();

      mctx.fillStyle = '#124670';
      mctx.fillRect(0, 0, w, h);

      const halfSpan = span * 0.5;
      const drawChunkSize = CHUNK_SIZE * scale + 0.6;
      this.world.cache.forEach((chunk) => {
        const wx = chunk.cx * CHUNK_SIZE;
        const wy = chunk.cy * CHUNK_SIZE;
        if (wx + CHUNK_SIZE < aircraft.x - halfSpan || wx > aircraft.x + halfSpan) return;
        if (wy + CHUNK_SIZE < aircraft.y - halfSpan || wy > aircraft.y + halfSpan) return;
        const sx = (wx - aircraft.x) * scale + cx;
        const sy = (wy - aircraft.y) * scale + cy;
        mctx.drawImage(chunk.canvas, sx, sy, drawChunkSize, drawChunkSize);
      });

      mctx.strokeStyle = 'rgba(244, 224, 174, 0.30)';
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.arc(cx, cy, cx * 0.56, 0, Math.PI * 2);
      mctx.stroke();

      mctx.fillStyle = '#fff1c9';
      mctx.font = 'bold 9px sans-serif';
      mctx.textAlign = 'center';
      mctx.fillText('N', cx, 11);

      // Ground AA turret markers (crisp golden-amber squares!)
      if (ground && ground.turrets.length > 0) {
        mctx.fillStyle = '#ffc048';
        mctx.strokeStyle = '#2c1a0a';
        mctx.lineWidth = 1.2;
        for (let i = 0; i < ground.turrets.length; i++) {
          const t = ground.turrets[i];
          let tx = (t.x - aircraft.x) * scale;
          let ty = (t.y - aircraft.y) * scale;
          const dist = Math.hypot(tx, ty);
          const maxR = cx - 6;
          if (dist > maxR) {
            tx = (tx / dist) * maxR;
            ty = (ty / dist) * maxR;
          }
          mctx.fillRect(cx + tx - 3.2, cy + ty - 3.2, 6.4, 6.4);
          mctx.strokeRect(cx + tx - 3.2, cy + ty - 3.2, 6.4, 6.4);
        }
      }

      // Kamikaze drone markers (bright orange dots)
      if (kamikaze && kamikaze.drones.length > 0) {
        mctx.fillStyle = '#ff9236';
        mctx.strokeStyle = '#fff2be';
        mctx.lineWidth = 1;
        for (let i = 0; i < kamikaze.drones.length; i++) {
          const dr = kamikaze.drones[i];
          let dx = (dr.x - aircraft.x) * scale;
          let dy = (dr.y - aircraft.y) * scale;
          const dist = Math.hypot(dx, dy);
          const maxR = cx - 6;
          if (dist > maxR) {
            dx = (dx / dist) * maxR;
            dy = (dy / dist) * maxR;
          }
          mctx.beginPath();
          mctx.arc(cx + dx, cy + dy, 3.0, 0, Math.PI * 2);
          mctx.fill();
          mctx.stroke();
        }
      }

      // Draw all active bosses (Crab = crimson diamond, Centipede = neon-green diamond)
      for (let i = 0; i < allBosses.length; i++) {
        const boss = allBosses[i];
        if (!boss || !boss.active || boss.defeated) continue;
        let bx = (boss.x - aircraft.x) * scale;
        let by = (boss.y - aircraft.y) * scale;
        const d = Math.hypot(bx, by);
        const maxR = cx - 7;
        if (d > maxR) {
          bx = (bx / d) * maxR;
          by = (by / d) * maxR;
        }
        mctx.save();
        mctx.translate(cx + bx, cy + by);
        mctx.rotate(Math.PI * 0.25);
        mctx.fillStyle = boss.id === 'centipede' ? '#7eff42' : '#ff4438';
        mctx.strokeStyle = '#fff2c2';
        mctx.lineWidth = 1.4;
        mctx.fillRect(-4.2, -4.2, 8.4, 8.4);
        mctx.strokeRect(-4.2, -4.2, 8.4, 8.4);
        mctx.restore();
      }

      // Player chevron
      mctx.translate(cx, cy);
      mctx.rotate(aircraft.angle);
      mctx.fillStyle = '#ff4d42';
      mctx.strokeStyle = '#fff3d1';
      mctx.lineWidth = 1.4;
      mctx.beginPath();
      mctx.moveTo(7, 0);
      mctx.lineTo(-5, -4.5);
      mctx.lineTo(-2.5, 0);
      mctx.lineTo(-5, 4.5);
      mctx.closePath();
      mctx.fill();
      mctx.stroke();

      mctx.restore();
    }
  }

  SB.HUD = {
    HUD
  };
})(window.Skybirds = window.Skybirds || {});
