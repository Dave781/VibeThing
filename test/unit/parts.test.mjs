import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createHelper } from '../../lib/helper.mjs';
import { createController } from '../../lib/controller.mjs';
import { createWeb } from '../../lib/web.mjs';
import { createSpotify } from '../../lib/spotify.mjs';
import { fakeSpotify, fakeVault } from '../fakes/spotify.mjs';
import { createLink, findSerial, STANDBY } from '../../lib/device.mjs';

const FAKE = path.join(import.meta.dirname, '../fakes/helper.mjs');
const node = (code, o) => createHelper(process.execPath, ['-e', code], o);

test('helper matches replies to requests that finish out of order', async t => {
  const h = node(`require('readline').createInterface({input:process.stdin}).on('line',l=>{const q=JSON.parse(l);setTimeout(()=>console.log(JSON.stringify({id:q.id,ok:true,result:q.n})),q.n)})`); t.after(() => h.stop());
  assert.deepEqual(await Promise.all([h.send('x', { n: 80 }), h.send('x', { n: 5 })]), [80, 5]);
});
test('helper answers null on timeout and after a crash, then recovers', async t => {
  const slow = node('process.stdin.resume()', { timeout: 50 }); t.after(() => slow.stop()); assert.equal(await slow.send('x'), null);
  const h = node(`require('readline').createInterface({input:process.stdin}).on('line',l=>{const q=JSON.parse(l);if(q.cmd==='die')process.exit(1);console.log(JSON.stringify({id:q.id,ok:true,result:'up'}))})`, { restartDelay: 10 }); t.after(() => h.stop());
  assert.equal(await h.send('die'), null); await new Promise(r => setTimeout(r, 60)); assert.equal(await h.send('ping'), 'up');
});

async function serve(t) {
  const h = createHelper(process.execPath, [FAKE]), controller = createController({ hw: h, calls: h, meetings: h, openApp: async () => {} }), spotify = createSpotify({ clientId: 'a'.repeat(32), redirect: 'http://127.0.0.1/x', vault: fakeVault(), fetch: fakeSpotify().fetch }), web = createWeb({ controller, spotify });
  await web.listen(0); t.after(async () => { await web.close(); h.stop(); }); await controller.poll.hardware();
  const port = web.server.address().port;
  // raw request, so the test controls the Host header
  const ask = (url, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port, path: url, method, headers }, a => { let b = ''; a.on('data', c => b += c).on('end', () => ok({ code: a.statusCode, body: b })); }); r.on('error', no); r.end(body); });
  return { ask, web, controller, spotify, helper: h, key: web.key };
}
const mute = JSON.stringify({ do: 'mute' });
test('commands need the key in a header, from the right host', async t => {
  const { ask, key, controller } = await serve(t);
  assert.equal((await ask('/do', { method: 'POST', body: mute })).code, 403);
  assert.equal((await ask('/do', { method: 'POST', body: mute, headers: { 'x-key': 'wrong' } })).code, 403);
  assert.equal((await ask(`/do?k=${key}`, { method: 'POST', body: mute })).code, 404, 'a key in the address is not enough');
  assert.equal((await ask('/do', { method: 'POST', body: mute, headers: { 'x-key': key, host: 'evil.example' } })).code, 403);
  assert.equal(controller.state.output.muted, false);
  assert.deepEqual(await ask('/do', { method: 'POST', body: mute, headers: { 'x-key': key } }), { code: 200, body: '{"ok":true}' });
  assert.equal(controller.state.output.muted, true);
});
test('bad, oversized, and unknown requests are refused', async t => {
  const { ask, key } = await serve(t), headers = { 'x-key': key }, post = body => ask('/do', { method: 'POST', body, headers });
  assert.equal((await post('not json')).code, 400); assert.equal((await post('{"do":"nope"}')).code, 400); assert.equal((await post('x'.repeat(3000))).code, 413);
  assert.equal((await ask('/../server.mjs', { headers })).code, 404); assert.equal((await ask('/config.json', { headers })).code, 404); assert.equal((await ask('/events')).code, 403);
});

test('a meeting goes from the helper to the page, and a tap on it back', async t => {
  const { ask, key, controller, helper } = await serve(t), start = Math.ceil(Date.now() / 6e4) * 6e4 + 5 * 6e4, headers = { 'x-key': key }; // whole minutes, as in a calendar
  await controller.poll.meetings(); assert.equal(controller.state.meeting, null); await helper.send('test.set', { values: { meetings: { access: 'ok', found: true, events: [{ id: 'e', title: 'Design review', start, end: start + 18e5, people: true }], alerts: [], stacked: false } } });
  await controller.poll.meetings(); const { id, title, when, starting } = controller.state.meeting; assert.equal(title, 'Design review'); assert.match(when, /^\d+:\d\d [AP]M, in [56] min$/); assert.equal(starting, false);
  assert.equal((await ask('/do', { method: 'POST', body: JSON.stringify({ do: 'meeting', id }), headers })).body, '{"ok":true}'); assert.equal(controller.state.meeting, null); await controller.poll.meetings(); assert.equal(controller.state.meeting, null);
});

test('the Spotify callback accepts only the sign-in it started, and shows no markup from the address', async t => {
  const { ask, spotify } = await serve(t); assert.equal((await ask('/spotify/callback?code=c&state=nope')).code, 400); const state = new URL(spotify.signInUrl()).searchParams.get('state');
  const bad = await ask('/spotify/callback?error=%3Cscript%3Ealert(1)%3C/script%3E&state=' + state); assert.equal(bad.code, 400); assert.doesNotMatch(bad.body, /<script>alert/);
  const again = new URL(spotify.signInUrl()).searchParams.get('state'), good = await ask('/spotify/callback?code=c&state=' + again); assert.equal(good.code, 200); assert.match(good.body, /Spotify is connected/); assert.equal(spotify.state.connected, true);
});

test('the Car Thing is found among other adb devices', () => {
  const list = 'List of devices attached\nTV123   device product:tv model:Some_TV\nCT456   device usb:1 product:spotify-car-thing model:Car_Thing device:evt\n';
  assert.equal(findSerial(list), 'CT456'); assert.equal(findSerial('List of devices attached\n'), null); assert.equal(findSerial('CT456 unauthorized model:Car_Thing\n'), null);
});
test('the link loads the page only when needed, and hands the screen back', async () => {
  let shown = STANDBY; const ran = [], loads = [];
  const link = createLink({ port: 1, devtoolsPort: 2, page: 'http://page', adb: async a => { ran.push(a.join(' ')); return 'CT1 device model:Car_Thing\n'; }, go: async (_, choose) => { const u = choose(shown); if (u) { shown = u; loads.push(u); } return !!u; } });
  assert.equal(await link.keep(), true); await link.keep(); assert.deepEqual(loads, ['http://page']);
  shown = STANDBY; await link.keep(); assert.equal(shown, 'http://page', 'comes back after the device restarts');
  await link.release(); assert.equal(shown, STANDBY); assert.ok(ran.includes('-s CT1 reverse --remove tcp:1'));
});
test('an unplugged device is reported once, not on every check', async () => {
  const lines = [], link = createLink({ port: 1, devtoolsPort: 2, page: 'x', adb: async () => '', log: (...a) => lines.push(a.join(' ')), go: async () => assert.fail('should not navigate') });
  await link.keep(); await link.keep(); assert.deepEqual(lines, ['Car Thing not reachable: not plugged in']); await link.release();
});
test('the page avoids syntax the Car Thing browser (Chromium 69) cannot read', () => {
  const web = f => fs.readFileSync(path.join(import.meta.dirname, '../../web', f), 'utf8');
  assert.doesNotMatch(web('app.js'), /\?\.[a-z([]|\?\?|\|\|=|&&=|\.replaceAll\(|\.at\(|replaceChildren|structuredClone/); assert.doesNotMatch(web('style.css'), /:is\(|:where\(|:has\(|\binset:|aspect-ratio|clamp\(|(^|[^-])gap:/m);
});
