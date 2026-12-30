// Puts the real page and the real controller, with a made-up Mac, into one web page: docs/index.html.
//   node demo/build.mjs   (run it after changing anything in web/, demo/, or the parts of lib/ named below)
import fs from 'node:fs';
import path from 'node:path';

const read = f => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8');
export const OUT = path.join(import.meta.dirname, '../docs/index.html');
function swap(text, pairs) { for (const [from, to] of pairs) { if (text.split(from).length !== 2) throw new Error(`Expected this exactly once: ${from.slice(0, 80)}`); text = text.replace(from, () => to); } return text; }
// A module becomes a function that returns what the demo needs from it, so the page also works when opened as a file.
const module = (file, needs, gives) => `(() => { ${needs}\n${read(file).replace(/^import .*$/gm, '').replace(/^export /gm, '')}\nreturn { ${gives} }; })()`;

export function build() {
  const font = [["url(/din.ttf)", "local('DIN Alternate Bold'), local('DIN Alternate'), local('Bahnschrift')"]]; // the fonts belong to macOS and Windows, so they are used only where they are installed
  const app = swap(read('web/app.js'), [['url = (path, v) => `url("/${path}?v=${encodeURIComponent(v)}&k=${encodeURIComponent(key)}")`', 'url = parent.vibething.art']]);
  const screen = swap(read('web/index.html'), [
    ['<link rel="icon" href="/icon.png"><link rel="stylesheet" href="/themes.css"><link rel="stylesheet" href="/style.css">', `<style>${read('web/themes.css')}${swap(read('web/style.css'), font)}</style><script>parent.vibething.connect(window)</script>`],
    ['<script src="/touch.js"></script><script src="/app.js"></script>', `<script>${read('web/touch.js')}</script><script>${app}</script>`],
  ]);
  const code = `const sessions = ${module('lib/sessions.mjs', '', 'SORTS, group, ago')};
const { createController } = ${module('lib/controller.mjs', `const { SORTS } = sessions, { createMeetings } = ${module('lib/meetings.mjs', '', 'createMeetings')};`, 'createController')};
const SCREEN = ${JSON.stringify(screen).replace(/</g, '\\u003c')};
${read('demo/mac.js')}`;
  return swap(read('demo/page.html'), [['/* style */', read('demo/page.css')], ['<!-- logo -->', read('brand/VibeThing.svg').trim()], ['/* code */', code]]);
}
if (import.meta.main) { fs.writeFileSync(OUT, build()); console.log(`Wrote ${path.relative(process.cwd(), OUT)}, ${Math.round(fs.statSync(OUT).size / 1024)} KB`); }
