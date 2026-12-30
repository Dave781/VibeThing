// The browser demo: the real page and controller, with a made-up Mac.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build, OUT } from '../../demo/build.mjs';
import { openBrowser } from './browser.mjs';

let b; before(async () => { b = await openBrowser(); }); after(() => b?.close());
const inside = e => b.run(`(() => { const document = window.document.getElementById('screen').contentDocument; return ${e}; })()`), press = q => b.run(`document.querySelector('${q}').click()`);
async function until(read, want, ms = 4000) { let got; for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 30))) { got = await read().catch(() => undefined); if (got === want) return; } assert.equal(got, want); }
const dial = () => inside("document.getElementById('value').textContent + ' ' + document.getElementById('what').textContent");
beforeEach(async () => { b.errors.length = 0; await b.goto('about:blank'); await b.goto(pathToFileURL(OUT).href); await until(dial, '1 finished'); });

test('the demo in docs is built from the page as it is now', () => assert.equal(fs.readFileSync(OUT, 'utf8'), build(), 'run node demo/build.mjs'));
test('a session that needs you opens on the Mac when the knob is pressed, and Allow lets it go on', async () => {
  await press('[data-do=ask]'); await until(dial, '1 needs you'); await b.key('Enter'); await b.sees('#chatsays', 'May I run the tests?'); await b.sees('#front', 'Claude'); await press('#allow'); await b.sees('#chatsays', 'Working');
});
test('turning the knob changes the volume of the Mac', async () => { await b.key('3'); await until(dial, '40 Volume'); await b.run('turn(1)'); await until(dial, '42 Volume'); await b.run('turn(-1); turn(-1)'); await until(dial, '38 Volume'); assert.equal(await b.run('mac.volume'), 38); });
test('a call opens its buttons, and muting shows on the Mac', async () => {
  await press('[data-do=call]'); await until(() => inside("document.querySelector('section.on').id"), 'calls'); await new Promise(r => setTimeout(r, 1100)); await b.key('m'); await b.sees('#zoomsays', 'Mic muted, camera on'); await press('[data-do=call]'); await until(() => b.run("document.getElementById('zoom').hidden"), true);
});
test('the lamp lights the page', async () => { assert.equal(await b.run("getComputedStyle(document.body, '::before').opacity"), '0'); await press('[data-key="4"]'); await until(() => inside("document.querySelector('section.on').id"), 'light'); await b.key('Enter'); await until(() => b.run("document.getElementById('lamp').className"), 'on'); });
test('it asks the internet for nothing, has no errors, and the only link is to the code', async () => {
  for (const k of '1234m') await b.key(k); await b.key('3'); await b.key('3'); await until(() => inside("document.getElementById('title').textContent"), 'Paper boats');
  assert.deepEqual(await b.run("performance.getEntriesByType('resource').map(r => r.name).filter(n => !n.startsWith('data:'))"), []); assert.deepEqual(await b.run("[...document.links].map(a => a.href)"), ['https://github.com/Dave781/VibeThing']); assert.equal(await inside("document.links.length"), 0); assert.deepEqual(b.errors, []);
});
