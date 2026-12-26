(function (SB) {
  'use strict';

  const { Simplex2D, mulberry32, hashCoords, clamp, smoothstep, lerpColor } = SB.Noise;

  const BIOMES = {
    ocean: {
      id: 'ocean',
      name: 'Mar de Cobalto',
      subtitle: 'Correntes turquesa e recifes antigos',
      accent: '#3ad1d9',
      chime: [293.66, 369.99, 440.0]
    },
    emerald: {
      id: 'emerald',
      name: 'Arquipélago Esmeralda',
      subtitle: 'Ilhas férteis banhadas pelo sol',
      accent: '#63d471',
      chime: [329.63, 415.30, 493.88]
    },
    bronze: {
      id: 'bronze',
      name: 'Serras de Bronze',
      subtitle: 'Platôs de terracota e moinhos de latão',
      accent: '#e09a4b',
      chime: [261.63, 329.63, 392.0]
    },
    amber: {
      id: 'amber',
      name: 'Dunas de Âmbar',
      subtitle: 'Areal dourado, oásis e ruínas',
      accent: '#f0c45c',
      chime: [293.66, 349.23, 440.0]
    },
    swamp: {
      id: 'swamp',
      name: 'Pântano de Vapor',
      subtitle: 'Lagoas de jade e gêiseres termais',
      accent: '#7cd1b8',
      chime: [246.94, 311.13, 369.99]
    },
    peaks: {
      id: 'peaks',
      name: 'Picos Nebulosos',
      subtitle: 'Cristas alpinas acima das nuvens',
      accent: '#cbdcf0',
      chime: [392.0, 493.88, 587.33]
    }
  };

  // Painterly RGB palettes matching Steambirds / golden-hour dieselpunk concept art
  const PAL = {
    deepSea:      [14, 54, 92],
    midSea:       [22, 86, 128],
    coastalSea:   [34, 134, 158],
    turquoise:    [66, 186, 188],
    reef:         [98, 208, 198],
    foam:         [238, 248, 244],

    wetSand:      [194, 162, 114],
    sand:         [232, 208, 152],

    grassLight:   [134, 178, 86],
    grassMid:     [96, 148, 68],
    forestFloor:  [58, 112, 56],

    terracottaLo: [176, 116, 78],
    terracottaHi: [204, 142, 92],
    bronzePlateau:[156, 124, 86],

    duneDark:     [206, 158, 82],
    duneGold:     [238, 198, 118],
    mesaRed:      [182, 98, 68],
    oasisWater:   [56, 178, 174],

    swampWater:   [54, 108, 96],
    swampMoss:    [78, 126, 86],
    swampMud:     [104, 110, 76],

    rockDark:     [92, 96, 104],
    rockMid:      [130, 134, 140],
    rockLight:    [168, 170, 172],
    snow:         [236, 242, 248]
  };

  class BiomeGenerator {
    constructor(seed) {
      this.seed = seed >>> 0;
      this.nElev = new Simplex2D(this.seed + 101);
      this.nDetail = new Simplex2D(this.seed + 211);
      this.nMoist = new Simplex2D(this.seed + 307);
      this.nTemp = new Simplex2D(this.seed + 409);
      this.nRidge = new Simplex2D(this.seed + 503);
      this.nWarp = new Simplex2D(this.seed + 607);
    }

    /**
     * Sample continuous terrain fields into a caller-provided object to avoid GC churn.
     */
    sampleInto(wx, wy, out) {
      const baseScale = 0.00072;
      const qx = this.nWarp.noise(wx * 0.0009 + 5.2, wy * 0.0009 + 1.3) * 260;
      const qy = this.nWarp.noise(wx * 0.0009 - 3.7, wy * 0.0009 + 9.2) * 260;
      const xw = wx + qx;
      const yw = wy + qy;

      const continent = this.nElev.fbm2D(xw * baseScale, yw * baseScale, 3, 2.02, 0.5);
      const islands = this.nDetail.fbm2D(xw * 0.0024 + 17.3, yw * 0.0024 - 9.1, 2, 2.1, 0.48);
      const ridge = this.nRidge.ridged2D(xw * 0.0018 - 4.4, yw * 0.0018 + 11.7, 2, 2.1, 0.5);

      // Gentle boost around spawn (0,0) so the player always starts over a dramatic archipelago
      const spawnDistSq = wx * wx + wy * wy;
      const spawnArchipelago = spawnDistSq < 3600000
        ? Math.exp(-spawnDistSq / 902500) * 0.22 * (0.55 + 0.45 * Math.sin(Math.atan2(wy, wx) * 3 + 0.8))
        : 0;

      let elevation = continent * 0.62 + islands * 0.26 + ridge * 0.14 + spawnArchipelago;

      // Subtle micro texture for painterly variety
      const micro = this.nDetail.noise(wx * 0.012, wy * 0.012) * 0.025;
      elevation = clamp(elevation + micro, 0, 1);

      const moisture = this.nMoist.fbm2D(xw * 0.00062 + 41.2, yw * 0.00062 - 27.8, 2, 2.0, 0.5);
      const temperature = this.nTemp.fbm2D(xw * 0.00052 - 19.6, yw * 0.00052 + 33.4, 2, 2.0, 0.5);

      let biomeId;
      if (elevation < 0.475) {
        biomeId = 'ocean';
      } else if (elevation > 0.77) {
        biomeId = 'peaks';
      } else if (elevation > 0.64 && moisture < 0.62) {
        biomeId = 'bronze';
      } else if (temperature > 0.58 && moisture < 0.46) {
        biomeId = 'amber';
      } else if (moisture > 0.62 && elevation < 0.58) {
        biomeId = 'swamp';
      } else {
        biomeId = 'emerald';
      }

      out.elevation = elevation;
      out.moisture = moisture;
      out.temperature = temperature;
      out.ridge = ridge;
      out.micro = micro;
      out.biomeId = biomeId;
      return out;
    }

    /**
     * Sample continuous terrain fields at world coordinate (wx, wy).
     */
    sample(wx, wy) {
      return this.sampleInto(wx, wy, {
        elevation: 0,
        moisture: 0,
        temperature: 0,
        ridge: 0,
        micro: 0,
        biomeId: 'ocean'
      });
    }

    /**
     * Compute painterly base RGB color for a sampled point.
     */
    getColor(s) {
      const e = s.elevation;
      const m = s.moisture;
      const t = s.temperature;
      const v = s.micro * 12;

      let rgb;
      if (e < 0.34) {
        rgb = lerpColor(PAL.deepSea, PAL.midSea, smoothstep(0.16, 0.34, e));
      } else if (e < 0.425) {
        rgb = lerpColor(PAL.midSea, PAL.coastalSea, smoothstep(0.34, 0.425, e));
      } else if (e < 0.465) {
        const k = smoothstep(0.425, 0.465, e);
        rgb = lerpColor(PAL.coastalSea, PAL.turquoise, k);
        // Subtle coral reef tint in warm shallows
        if (t > 0.48 && m < 0.65) {
          rgb = lerpColor(rgb, PAL.reef, smoothstep(0.43, 0.462, e) * 0.45);
        }
      } else if (e < 0.478) {
        // Soft shoreline foam line blending smoothly into shallow turquoise
        const fIn = smoothstep(0.464, 0.474, e);
        const fOut = smoothstep(0.474, 0.478, e);
        const peak = lerpColor(PAL.turquoise, PAL.foam, fIn * 0.58);
        rgb = lerpColor(peak, PAL.wetSand, fOut * 0.85);
      } else if (e < 0.514) {
        if (s.biomeId === 'swamp') {
          rgb = lerpColor(PAL.swampWater, PAL.swampMoss, smoothstep(0.478, 0.514, e));
        } else {
          const sandT = smoothstep(0.478, 0.502, e);
          const baseSand = lerpColor(PAL.wetSand, PAL.sand, sandT);
          let landEdge = PAL.grassLight;
          if (s.biomeId === 'amber') landEdge = PAL.duneGold;
          else if (s.biomeId === 'bronze') landEdge = PAL.terracottaLo;
          rgb = lerpColor(baseSand, landEdge, smoothstep(0.500, 0.514, e));
        }
      } else if (e > 0.77) {
        const peakT = smoothstep(0.77, 0.90, e);
        if (peakT < 0.52) {
          rgb = lerpColor(PAL.rockDark, PAL.rockLight, peakT / 0.52);
        } else {
          rgb = lerpColor(PAL.rockLight, PAL.snow, smoothstep(0.52, 0.85, peakT));
        }
      } else if (s.biomeId === 'amber') {
        const duneT = smoothstep(0.50, 0.68, e);
        if (m > 0.39 && e < 0.545) {
          // Oasis lagoon
          rgb = lerpColor(PAL.oasisWater, PAL.grassLight, smoothstep(0.525, 0.545, e));
        } else if (e > 0.61) {
          rgb = lerpColor(PAL.duneDark, PAL.mesaRed, smoothstep(0.60, 0.66, e));
        } else {
          rgb = lerpColor(PAL.duneGold, PAL.duneDark, 0.25 + 0.55 * duneT);
        }
      } else if (s.biomeId === 'bronze') {
        const h = smoothstep(0.60, 0.76, e);
        rgb = lerpColor(PAL.terracottaLo, PAL.terracottaHi, smoothstep(0.0, 0.55, h));
        rgb = lerpColor(rgb, PAL.bronzePlateau, smoothstep(0.55, 1.0, h) * 0.65);
      } else if (s.biomeId === 'swamp') {
        const w = smoothstep(0.50, 0.58, e);
        rgb = lerpColor(PAL.swampWater, PAL.swampMoss, w);
        if (s.ridge > 0.62) {
          rgb = lerpColor(rgb, PAL.swampMud, 0.38);
        }
      } else {
        // Emerald archipelago (default lush land)
        const g = smoothstep(0.50, 0.65, e);
        rgb = lerpColor(PAL.grassLight, PAL.grassMid, g);
        if (m > 0.48 && e > 0.53) {
          rgb = lerpColor(rgb, PAL.forestFloor, smoothstep(0.48, 0.72, m) * 0.7);
        }
      }

      // Slight painterly grain
      return [
        clamp(Math.round(rgb[0] + v * 16), 0, 255),
        clamp(Math.round(rgb[1] + v * 14), 0, 255),
        clamp(Math.round(rgb[2] + v * 10), 0, 255)
      ];
    }

    /**
     * Deterministic props & dieselpunk landmarks inside a chunk.
     * Returned coordinates are in local chunk space [0, chunkSize).
     */
    generateChunkProps(cx, cy, chunkSize) {
      const rng = mulberry32(hashCoords(cx, cy, this.seed + 777));
      const statics = [];
      const animated = [];

      const worldX0 = cx * chunkSize;
      const worldY0 = cy * chunkSize;

      // 1. Trees / foliage / desert rocks
      const attempts = 30;
      for (let i = 0; i < attempts; i++) {
        const lx = rng() * chunkSize;
        const ly = rng() * chunkSize;
        const s = this.sample(worldX0 + lx, worldY0 + ly);

        if (s.elevation > 0.515 && s.elevation < 0.75) {
          if (s.biomeId === 'emerald' && s.moisture > 0.36 && rng() < 0.8) {
            statics.push({
              type: 'tree',
              x: lx,
              y: ly,
              r: 6 + rng() * 7,
              variant: Math.floor(rng() * 3),
              rot: rng() * Math.PI * 2
            });
          } else if (s.biomeId === 'swamp' && rng() < 0.55) {
            statics.push({
              type: 'willow',
              x: lx,
              y: ly,
              r: 7 + rng() * 6,
              rot: rng() * Math.PI * 2
            });
          } else if (s.biomeId === 'amber' && rng() < 0.28) {
            statics.push({
              type: rng() < 0.45 ? 'ruin' : 'rock',
              x: lx,
              y: ly,
              r: 5 + rng() * 6,
              rot: rng() * Math.PI * 2
            });
          } else if (s.biomeId === 'bronze' && rng() < 0.36) {
            statics.push({
              type: rng() < 0.3 ? 'pine' : 'rock',
              x: lx,
              y: ly,
              r: 5 + rng() * 6,
              rot: rng() * Math.PI * 2
            });
          }
        } else if (s.elevation > 0.76 && s.elevation < 0.86 && rng() < 0.35) {
          statics.push({
            type: 'rock',
            x: lx,
            y: ly,
            r: 5 + rng() * 7,
            rot: rng() * Math.PI * 2
          });
        }
      }

      // 2. Signature dieselpunk landmarks (sparse, memorable sights)
      const centerS = this.sample(worldX0 + chunkSize * 0.5, worldY0 + chunkSize * 0.5);
      const landmarkRoll = rng();

      if (centerS.elevation > 0.58 && centerS.elevation < 0.75 && landmarkRoll < 0.38) {
        // Brass windmill on sunlit highland/emerald ridge
        const lx = 48 + rng() * (chunkSize - 96);
        const ly = 48 + rng() * (chunkSize - 96);
        const ls = this.sample(worldX0 + lx, worldY0 + ly);
        if (ls.elevation > 0.54 && ls.elevation < 0.76) {
          animated.push({
            type: 'windmill',
            x: lx,
            y: ly,
            wx: worldX0 + lx,
            wy: worldY0 + ly,
            speed: (rng() < 0.5 ? 1 : -1) * (0.9 + rng() * 0.65),
            phase: rng() * Math.PI * 2
          });
        }
      } else if (centerS.elevation > 0.46 && centerS.elevation < 0.53 && landmarkRoll < 0.30) {
        // Coastal lighthouse or airship wooden dock
        const lx = 52 + rng() * (chunkSize - 104);
        const ly = 52 + rng() * (chunkSize - 104);
        const ls = this.sample(worldX0 + lx, worldY0 + ly);
        if (ls.elevation > 0.48 && ls.elevation < 0.56) {
          if (rng() < 0.52) {
            animated.push({
              type: 'lighthouse',
              x: lx,
              y: ly,
              wx: worldX0 + lx,
              wy: worldY0 + ly,
              speed: 0.75 + rng() * 0.35,
              phase: rng() * Math.PI * 2
            });
          } else {
            statics.push({
              type: 'dock',
              x: lx,
              y: ly,
              rot: rng() * Math.PI * 2
            });
          }
        }
      } else if (centerS.biomeId === 'swamp' && landmarkRoll < 0.55) {
        // Rising steam geyser vents
        const lx = 44 + rng() * (chunkSize - 88);
        const ly = 44 + rng() * (chunkSize - 88);
        animated.push({
          type: 'steam',
          x: lx,
          y: ly,
          wx: worldX0 + lx,
          wy: worldY0 + ly,
          phase: rng() * 10
        });
      } else if (centerS.elevation < 0.43 && landmarkRoll < 0.20) {
        // Tiny peaceful sailboat drifting in cobalt ocean
        const lx = 40 + rng() * (chunkSize - 80);
        const ly = 40 + rng() * (chunkSize - 80);
        animated.push({
          type: 'boat',
          x: lx,
          y: ly,
          wx: worldX0 + lx,
          wy: worldY0 + ly,
          dir: rng() * Math.PI * 2,
          speed: 9 + rng() * 8,
          phase: rng() * Math.PI * 2
        });
      }

      // Subtle coastal foam rings near beaches
      if (centerS.elevation > 0.45 && centerS.elevation < 0.49 && rng() < 0.65) {
        for (let k = 0; k < 2; k++) {
          const lx = 36 + rng() * (chunkSize - 72);
          const ly = 36 + rng() * (chunkSize - 72);
          const ls = this.sample(worldX0 + lx, worldY0 + ly);
          if (ls.elevation > 0.455 && ls.elevation < 0.48) {
            animated.push({
              type: 'foam',
              x: lx,
              y: ly,
              wx: worldX0 + lx,
              wy: worldY0 + ly,
              r: 10 + rng() * 14,
              phase: rng() * Math.PI * 2
            });
          }
        }
      }

      return { statics, animated };
    }
  }

  SB.Biomes = {
    BIOMES,
    BiomeGenerator
  };
})(window.Skybirds = window.Skybirds || {});
