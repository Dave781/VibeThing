// Every color scheme has to be readable at arm's length, and its status colors have to stay apart, with or without color blindness.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { THEMES, DEFAULTS } from '../../lib/controller.mjs';

const web = f => fs.readFileSync(path.join(import.meta.dirname, '../../web', f), 'utf8');
const colors = body => Object.fromEntries([...body.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(m => [m[1], m[2]])), shared = colors(web('themes.css').match(/:root \{([^}]*)\}/)[1]);
const schemes = Object.fromEntries([...web('themes.css').matchAll(/\[data-theme=(\w+)\] \{([^}]*)\}/g)].map(([, name, body]) => [name, { ...shared, ...colors(body) }]));

const linear = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
const luminance = h => { const [r, g, b] = linear(h); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const VISION = { // Machado, Oliveira and Fernandes 2009, full severity
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], protanopia: [[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]],
  deuteranopia: [[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.01182, .04294, .968881]], tritanopia: [[1.255528, -.076749, -.178779], [-.078411, .930809, .147602], [.004733, .691367, .3039]] };
function seen(hex, matrix) { // OKLab, after simulating the vision
  const c = linear(hex), [r, g, b] = matrix.map(m => Math.max(0, Math.min(1, m[0] * c[0] + m[1] * c[1] + m[2] * c[2])));
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
const apart = (a, b, matrix) => Math.hypot(...seen(a, matrix).map((x, i) => x - seen(b, matrix)[i]));

test('the schemes in the file, the settings screen, and the controller are the same', () => {
  const names = Object.keys(THEMES); assert.deepEqual(Object.keys(schemes), names); assert.deepEqual([...web('index.html').matchAll(/data-theme="(\w+)"/g)].map(m => m[1]), names); assert.deepEqual([DEFAULTS.light, DEFAULTS.dark], ['violet', 'violetdark'], 'a matching pair is the default'); for (const n of names.filter(n => THEMES[n] === 'light')) assert.equal(THEMES[n + 'dark'], 'dark', n + ' has a dark half');
  for (const [name, s] of Object.entries(schemes)) assert.equal(luminance(s.ground) > .5 ? 'light' : 'dark', THEMES[name], name + ' is filed under the right mode');
  for (const [name, s] of Object.entries(schemes)) assert.deepEqual(Object.keys(s), Object.keys(schemes.harbor), name + ' defines every color');
});
test('the page uses the colors a scheme defines, all of them and no others', () => { const used = new Set([...web('style.css').matchAll(/var\(--([\w-]+)\)/g)].map(m => m[1])); assert.deepEqual([...used].sort(), Object.keys(schemes.harbor).sort()); });
test('needs you and finished are the Claude app\'s own colors, working is violet, and all three are easy to tell apart for every kind of vision', () => {
  for (const [name, s] of Object.entries(schemes)) assert.deepEqual([s.need, s.done, s.busy], ['#fbb315', '#257de0', THEMES[name] === 'light' ? '#6329b7' : '#c29af6'], name);
  const close = []; for (const [name, s] of Object.entries(schemes)) for (const [kind, m] of Object.entries(VISION)) for (const [a, b] of [['need', 'done'], ['need', 'busy'], ['done', 'busy']]) { const d = apart(s[a], s[b], m); if (d < .1) close.push(`${name}: ${a} and ${b}, ${kind}: ${d.toFixed(3)}`); }
  assert.deepEqual(close, []);
});
test('the light scheme is white, with cool grays', () => { const [r, g, b] = linear(schemes.violet.panel); assert.equal(schemes.violet.ground, '#ffffff'); assert.ok(b >= r && b >= g, schemes.violet.panel); });

for (const [name, s] of Object.entries(schemes)) {
  const low = need => need.map(([a, b, min]) => [a, b, min, +contrast(s[a], s[b]).toFixed(2)]).filter(([, , min, got]) => got < min), light = THEMES[name] === 'light';
  test(`${name}: text is readable`, () => assert.deepEqual(low([['text', 'ground', 7], ['text', 'panel', 7], ['text', 'soft', 7], ['quiet', 'ground', 4.5], ['quiet', 'panel', 4.5], ['on-accent', 'accent', 4.5], ['on-strong', 'strong', 7], ['muted-text', 'ground', 4.5], ['muted-text', 'panel', 4.5],
    ['text', 'claude', 7], ['text', 'codex', 7], ['quiet', 'claude', 4.5], ['quiet', 'codex', 4.5], ['on-need', 'need', 7], ['on-done', 'done', 4], ['on-muted', 'muted', 4], ['logo', 'panel', 7], ['on-logo', 'strong', 7]]), [])); // on-done and on-muted are the app's own white on blue and red, for large words
  test(`${name}: buttons, status, and the dial stand out from what is behind them`, () => assert.deepEqual(low([['panel', 'ground', light ? 1.25 : 1.15], ['accent', 'ground', 3], ...['ground', 'claude', 'codex'].flatMap(on => [['need-edge', on, 3], ['done', on, 3], ['busy', on, 5]])]), []));
  test(`${name}: Claude and Codex differ slightly for every kind of vision, neither is bright, and Codex is not green`, () => {
    for (const [kind, m] of Object.entries(VISION)) assert.ok(apart(s.claude, s.codex, m) >= .04, `${kind}: ${apart(s.claude, s.codex, m).toFixed(3)}`); assert.ok(apart(s.claude, s.codex, VISION.normal) < .1);
    for (const app of ['claude', 'codex']) assert.ok(Math.hypot(...seen(s[app], VISION.normal).slice(1)) < .08, app); const [r, g, b] = linear(s.codex); assert.ok(g < Math.max(r, b));
  });
  test(`${name}: a button that is switched on does not look like Muted or Leave`, () => assert.ok(apart(s.soft, s.muted, VISION.normal) >= .2, apart(s.soft, s.muted, VISION.normal).toFixed(3)));
  test(`${name}: where you are does not look like needs you or finished`, () => { for (const status of ['need', 'done']) assert.ok(apart(s.accent, s[status], VISION.normal) >= .1, status); });
}
