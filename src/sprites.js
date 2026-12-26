(function (SB) {
  'use strict';

  const DEFAULT_PATHS = {
    player_albatroz: 'assets/sprites/player_albatroz.png?v=8',
    crab_hull: 'assets/sprites/crab_hull.png?v=8',
    crab_turret: 'assets/sprites/crab_turret.png?v=8',
    crab_hook: 'assets/sprites/crab_hook.png?v=8',
    rad_hazards: 'assets/sprites/rad_hazards.png?v=8',
    centipede_parts: 'assets/sprites/centipede_parts.png?v=8',
    kamikaze_drone: 'assets/sprites/kamikaze_drone.png?v=8',
    aa_base: 'assets/sprites/aa_base.png?v=8',
    aa_turret: 'assets/sprites/aa_turret.png?v=8',
    aa_ruin: 'assets/sprites/aa_ruin.png?v=8',
    player_bomb: 'assets/sprites/player_bomb.png?v=8',
    mod_hull_crimson: 'assets/sprites/mod/hull_crimson.png?v=8',
    mod_hull_ironclad: 'assets/sprites/mod/hull_ironclad.png?v=8',
    mod_hull_stealth: 'assets/sprites/mod/hull_stealth.png?v=8',
    mod_hull_royal: 'assets/sprites/mod/hull_royal.png?v=8',
    mod_cabin_ace: 'assets/sprites/mod/cabin_ace.png?v=8',
    mod_cabin_dome: 'assets/sprites/mod/cabin_dome.png?v=8',
    mod_cabin_tesla: 'assets/sprites/mod/cabin_tesla.png?v=8',
    mod_cabin_gunner: 'assets/sprites/mod/cabin_gunner.png?v=8',
    mod_lift_biplane: 'assets/sprites/mod/lift_biplane.png?v=8',
    mod_lift_delta: 'assets/sprites/mod/lift_delta.png?v=8',
    mod_lift_swept: 'assets/sprites/mod/lift_swept.png?v=8',
    mod_lift_rotors: 'assets/sprites/mod/lift_rotors.png?v=8',
    mod_prop_rockets: 'assets/sprites/mod/prop_rockets.png?v=8',
    mod_prop_turbine: 'assets/sprites/mod/prop_turbine.png?v=8',
    mod_prop_pulse: 'assets/sprites/mod/prop_pulse.png?v=8',
    mod_wpn_mg: 'assets/sprites/mod/wpn_mg.png?v=8',
    mod_wpn_cannon: 'assets/sprites/mod/wpn_cannon.png?v=8',
    mod_wpn_gatling: 'assets/sprites/mod/wpn_gatling.png?v=8',
    mod_wpn_tesla: 'assets/sprites/mod/wpn_tesla.png?v=8',
    mod_wpn_side_pod: 'assets/sprites/mod/wpn_side_pod.png?v=8',
    mod_wpn_flamer: 'assets/sprites/mod/wpn_flamer.png?v=8',
    mod_wpn_turret: 'assets/sprites/mod/wpn_turret.png?v=8',
    mod_wpn_shield_gen: 'assets/sprites/mod/wpn_shield_gen.png?v=8'
  };

  class SpriteBank {
    constructor() {
      this.images = {};
      this.ready = {};
      this.loadedCount = 0;
      this.totalCount = Object.keys(DEFAULT_PATHS).length;

      // Scratch canvas used for crisp solid white hit-flash tinting
      this._flashCanvas = document.createElement('canvas');
      this._flashCanvas.width = 256;
      this._flashCanvas.height = 256;
      this._flashCtx = this._flashCanvas.getContext('2d');

      this._loadAll();
    }

    _loadAll() {
      const inline = window.SKYBIRDS_SPRITES || null;
      const keys = Object.keys(DEFAULT_PATHS);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          this.ready[key] = true;
          this.loadedCount++;
        };
        img.onerror = () => {
          this.ready[key] = false;
        };
        img.src = (inline && inline[key]) ? inline[key] : DEFAULT_PATHS[key];
        this.images[key] = img;
      }
    }

    isReady(key) {
      return !!this.ready[key] && this.images[key] && this.images[key].complete && this.images[key].naturalWidth > 0;
    }

    /**
     * Draw a single frame from a horizontal sprite strip centered at (0, 0).
     * When flashAlpha > 0, overlays a crisp white hit-flash silhouette!
     */
    drawFrame(ctx, key, frameIdx, frameCount, drawW, drawH, flashAlpha) {
      if (!this.isReady(key)) return false;
      const img = this.images[key];
      const fw = img.naturalWidth / frameCount;
      const fh = img.naturalHeight;
      const sx = Math.floor(frameIdx * fw);

      ctx.drawImage(img, sx, 0, fw, fh, -drawW * 0.5, -drawH * 0.5, drawW, drawH);

      if (flashAlpha && flashAlpha > 0.02) {
        const fc = this._flashCanvas;
        const fctx = this._flashCtx;
        const tw = Math.min(256, Math.max(32, Math.round(fw)));
        const th = Math.min(256, Math.max(32, Math.round(fh)));
        if (fc.width !== tw || fc.height !== th) {
          fc.width = tw;
          fc.height = th;
        }
        fctx.globalCompositeOperation = 'source-over';
        fctx.clearRect(0, 0, tw, th);
        fctx.drawImage(img, sx, 0, fw, fh, 0, 0, tw, th);
        fctx.globalCompositeOperation = 'source-in';
        fctx.fillStyle = '#fff6dc';
        fctx.fillRect(0, 0, tw, th);
        fctx.globalCompositeOperation = 'source-over';

        ctx.save();
        ctx.globalAlpha = Math.min(0.85, flashAlpha);
        ctx.drawImage(fc, 0, 0, tw, th, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        ctx.restore();
      }

      return true;
    }

    /**
     * Draw a soft dark silhouette shadow of a sprite frame for crisp aerial depth.
     */
    drawShadow(ctx, key, frameIdx, frameCount, drawW, drawH, alpha) {
      if (!this.isReady(key)) return false;
      const img = this.images[key];
      const fw = img.naturalWidth / frameCount;
      const fh = img.naturalHeight;
      const sx = Math.floor(frameIdx * fw);

      const fc = this._flashCanvas;
      const fctx = this._flashCtx;
      const tw = 96;
      const th = Math.max(32, Math.round((fh / fw) * 96));
      if (fc.width !== tw || fc.height !== th) {
        fc.width = tw;
        fc.height = th;
      }
      fctx.globalCompositeOperation = 'source-over';
      fctx.clearRect(0, 0, tw, th);
      fctx.drawImage(img, sx, 0, fw, fh, 0, 0, tw, th);
      fctx.globalCompositeOperation = 'source-in';
      fctx.fillStyle = '#091522';
      fctx.fillRect(0, 0, tw, th);
      fctx.globalCompositeOperation = 'source-over';

      ctx.save();
      ctx.globalAlpha = alpha || 0.28;
      ctx.drawImage(fc, 0, 0, tw, th, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      ctx.restore();
      return true;
    }
  }

  SB.Sprites = {
    SpriteBank
  };
})(window.Skybirds = window.Skybirds || {});
