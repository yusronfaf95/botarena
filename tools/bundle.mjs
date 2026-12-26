// Bundle the game into one self-contained game/index.html.
// ES modules do not load from file:// in Chrome (CORS, origin null), and
// the hand-in must load offline as static files, so the shipped page
// inlines CSS + a classic script built from src/engine.js, src/bots.js
// and src/ui.js. Run after editing anything in src/ or the template:
//   node tools/bundle.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const stripModule = (code) => code
  .replace(/^import[\s\S]*?;\n/gm, '')
  .replace(/^export\s+/gm, '');

const js = [stripModule(read('src/engine.js')), stripModule(read('src/bots.js')),
  stripModule(read('src/ui.js'))].join('\n');
if (js.includes('</script')) throw new Error('bundled JS contains </script');
const css = read('src/style.css');
if (css.includes('</style')) throw new Error('CSS contains </style');

const html = read('index.template.html')
  .replace('<link rel="stylesheet" href="src/style.css">', () => `<style>\n${css}\n</style>`)
  .replace('<script type="module" src="src/ui.js"></script>',
    () => `<script>\n'use strict';\n${js}\n</script>`);
if (html.includes('src/ui.js') || html.includes('src/style.css')) {
  throw new Error('template placeholders not replaced');
}
mkdirSync(join(root, 'game'), { recursive: true });
writeFileSync(join(root, 'game/index.html'), html);
console.log(`game/index.html written (${html.length} bytes, self-contained)`);
