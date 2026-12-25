// Stamps index.html with a version taken from the game's own files, so a browser never mixes a fresh page
// with scripts or styles it cached earlier. Run before committing a change to src/, engines/ or style.css:
//   node scripts/stamp.mjs
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const modules = readdirSync(new URL('src/', root)).filter((name) => name.endsWith('.js')).sort();
const engines = readdirSync(new URL('engines/', root), { recursive: true }).filter((name) => /\.(net|mjs|wasm)$/.test(name)).sort();
const hash = createHash('sha1');
for (const file of ['style.css', ...modules.map((name) => `src/${name}`), ...engines.map((name) => `engines/${name}`)]) hash.update(readFileSync(new URL(file, root)));
const version = hash.digest('hex').slice(0, 8);

// The import map sends every module import to its versioned address; the source files stay as they are.
const map = { imports: Object.fromEntries(modules.map((name) => [`./src/${name}`, `./src/${name}?v=${version}`])) };
const page = new URL('index.html', root);
const html = readFileSync(page, 'utf8')
  .replace(/\n  <script type="importmap">.*?<\/script>/s, '')
  .replace(/href="style\.css(\?v=\w+)?"/, `href="style.css?v=${version}"`)
  .replace(/(\n  <link rel="stylesheet" href="style\.css[^>]*>)/, `$1\n  <script type="importmap">${JSON.stringify(map)}</script>`)
  .replace(/src="src\/ui\.js(\?v=\w+)?"/, `src="src/ui.js?v=${version}"`);
writeFileSync(page, html);
console.log(version);
