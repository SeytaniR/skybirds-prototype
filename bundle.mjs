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
  'src/aircraft.js',
  'src/atmosphere.js',
  'src/audio.js',
  'src/controls.js',
  'src/hud.js',
  'src/main.js'
];

let html = fs.readFileSync(indexPath, 'utf8');

const combinedJs = modules
  .map((rel) => {
    const code = fs.readFileSync(path.join(__dirname, rel), 'utf8');
    return `/* === ${rel} === */\n${code}`;
  })
  .join('\n\n');

// Replace all external script tags with one inline bundle
const scriptBlockRegex = /\s*<script src="src\/noise\.js"><\/script>[\s\S]*?<script src="src\/main\.js"><\/script>/;
if (!scriptBlockRegex.test(html)) {
  throw new Error('Could not find script block in index.html');
}

html = html.replace(scriptBlockRegex, `\n  <script>\n${combinedJs}\n  </script>`);

fs.writeFileSync(outPath, html, 'utf8');
console.log(`Bundled ${modules.length} modules -> ${outPath} (${Buffer.byteLength(html)} bytes)`);
