import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.join(__dirname, 'index.html');
const outPath = path.join(__dirname, 'dist-standalone.html');

const modules = [
  'src/noise.js',
  'src/biomes.js',
  'src/world.js',
  'src/sprites.js',
  'src/modularBuilder.js',
  'src/combat.js',
  'src/aircraft.js',
  'src/crabBoss.js',
  'src/centipedeBoss.js',
  'src/kamikazeDrones.js',
  'src/groundEnemies.js',
  'src/weather.js',
  'src/atmosphere.js',
  'src/audio.js',
  'src/controls.js',
  'src/hud.js',
  'src/main.js'
];

const sprites = {
  player_albatroz: 'assets/sprites/player_albatroz.png',
  crab_hull: 'assets/sprites/crab_hull.png',
  crab_turret: 'assets/sprites/crab_turret.png',
  crab_hook: 'assets/sprites/crab_hook.png',
  rad_hazards: 'assets/sprites/rad_hazards.png',
  centipede_parts: 'assets/sprites/centipede_parts.png',
  kamikaze_drone: 'assets/sprites/kamikaze_drone.png',
  aa_base: 'assets/sprites/aa_base.png',
  aa_turret: 'assets/sprites/aa_turret.png',
  aa_ruin: 'assets/sprites/aa_ruin.png',
  player_bomb: 'assets/sprites/player_bomb.png',
  mod_hull_crimson: 'assets/sprites/mod/hull_crimson.png',
  mod_hull_ironclad: 'assets/sprites/mod/hull_ironclad.png',
  mod_hull_stealth: 'assets/sprites/mod/hull_stealth.png',
  mod_hull_royal: 'assets/sprites/mod/hull_royal.png',
  mod_cabin_ace: 'assets/sprites/mod/cabin_ace.png',
  mod_cabin_dome: 'assets/sprites/mod/cabin_dome.png',
  mod_cabin_tesla: 'assets/sprites/mod/cabin_tesla.png',
  mod_cabin_gunner: 'assets/sprites/mod/cabin_gunner.png',
  mod_lift_biplane: 'assets/sprites/mod/lift_biplane.png',
  mod_lift_delta: 'assets/sprites/mod/lift_delta.png',
  mod_lift_swept: 'assets/sprites/mod/lift_swept.png',
  mod_lift_rotors: 'assets/sprites/mod/lift_rotors.png',
  mod_prop_rockets: 'assets/sprites/mod/prop_rockets.png',
  mod_prop_turbine: 'assets/sprites/mod/prop_turbine.png',
  mod_prop_pulse: 'assets/sprites/mod/prop_pulse.png',
  mod_wpn_mg: 'assets/sprites/mod/wpn_mg.png',
  mod_wpn_cannon: 'assets/sprites/mod/wpn_cannon.png',
  mod_wpn_gatling: 'assets/sprites/mod/wpn_gatling.png',
  mod_wpn_tesla: 'assets/sprites/mod/wpn_tesla.png',
  mod_wpn_side_pod: 'assets/sprites/mod/wpn_side_pod.png',
  mod_wpn_flamer: 'assets/sprites/mod/wpn_flamer.png',
  mod_wpn_turret: 'assets/sprites/mod/wpn_turret.png',
  mod_wpn_shield_gen: 'assets/sprites/mod/wpn_shield_gen.png'
};

let html = fs.readFileSync(indexPath, 'utf8');

// Inline base64 PNG sprite sheets so dist-standalone.html is 100% offline/self-contained!
const spriteEntries = Object.entries(sprites).map(([key, rel]) => {
  const buf = fs.readFileSync(path.join(__dirname, rel));
  return `  ${JSON.stringify(key)}: "data:image/png;base64,${buf.toString('base64')}"`;
});
const spriteBlock = `window.SKYBIRDS_SPRITES = {\n${spriteEntries.join(',\n')}\n};`;

const combinedJs = [
  spriteBlock,
  ...modules.map((rel) => {
    const code = fs.readFileSync(path.join(__dirname, rel), 'utf8');
    return `/* === ${rel} === */\n${code}`;
  })
].join('\n\n');

const scriptBlockRegex = /\s*<script src="src\/noise\.js(?:\?[^"]*)?"><\/script>[\s\S]*?<script src="src\/main\.js(?:\?[^"]*)?"><\/script>/;
if (!scriptBlockRegex.test(html)) {
  throw new Error('Could not find script block in index.html');
}

html = html.replace(scriptBlockRegex, `\n  <script>\n${combinedJs}\n  </script>`);

fs.writeFileSync(outPath, html, 'utf8');
console.log(`Bundled ${modules.length} modules + ${spriteEntries.length} PNG sprites -> ${outPath} (${Math.round(Buffer.byteLength(html) / 1024)} KB)`);
