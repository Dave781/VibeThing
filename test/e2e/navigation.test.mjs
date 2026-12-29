// Getting around: back, settings, and what the fifth button does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
const x = useController();
const shown = () => x.b.run("document.querySelector('section.on').id"), theme = () => x.b.run('document.documentElement.dataset.theme'), backShows = () => x.b.run("getComputedStyle(document.getElementById('back')).display !== 'none'");
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, want, ms = 2000) => { let got; for (let i = 0; i < ms / 20; i++) { got = await f(); if (got === want) return; await new Promise(r => setTimeout(r, 20)); } assert.equal(got, want); };

test('back retraces the screens you came through, by button or by touch', async () => {
  assert.equal(await backShows(), false, 'nowhere to go back to yet'); for (const k of ['2', '3', '4', 'm']) await x.b.key(k); assert.equal(await shown(), 'settings');
  await x.b.key('Escape'); assert.equal(await shown(), 'light'); await x.b.tap('#back'); assert.equal(await shown(), 'music'); await x.b.key('Escape'); assert.equal(await shown(), 'calls'); await x.b.tap('#back'); assert.equal(await shown(), 'sessions'); assert.equal(await backShows(), false);
  await x.b.key('Escape'); assert.equal(await shown(), 'sessions', 'nothing breaks at the start');
});
test('pressing the same button twice does not add a step', async () => { await x.b.key('2'); await x.b.key('2'); await x.b.key('Escape'); assert.equal(await shown(), 'sessions'); });
test('Desk steps through light, webcam, and settings, and reopens the light or webcam you used last', async () => {
  for (const want of ['light', 'camera', 'settings', 'light']) { await x.b.key('4'); assert.equal(await shown(), want); } await x.b.key('Escape'); assert.equal(await shown(), 'settings'); await x.b.tap('section.on [data-desk=camera]'); await x.b.key('1'); await x.b.key('4'); assert.equal(await shown(), 'camera');
});
test('settings can be reached during a call, by button and by touch, without touching the mic', async () => {
  await x.set({ zoom: ZOOM }); await x.b.sees('#corner', 'Mic live'); await x.settled(); for (let i = 0; i < 3; i++) await x.b.key('4'); assert.equal(await shown(), 'settings'); await x.b.sees('#tabs .on', 'Desk');
  await x.b.key('2'); await x.b.key('4'); await x.b.tap('section.on [data-desk=settings]'); assert.equal(await shown(), 'settings'); await x.b.tap('#schemes [data-theme=night]'); await until(theme, 'night'); await x.b.tap('[data-mode=light]'); await until(theme, 'violet'); assert.equal((await x.log('call')).length, 0);
});
test('the on-screen back button is an arrow, with no word', async () => { await x.b.key('2'); assert.equal(await x.b.text('#back'), ''); assert.equal(await x.b.run("document.querySelector('#back svg').getBoundingClientRect().width"), 34); assert.equal(await x.b.run("document.getElementById('back').getAttribute('aria-label')"), 'Back'); });
test('back closes a list first, then leaves the screen', async () => { await x.b.key('2'); await x.b.tap('[data-pick=mic]'); assert.equal(await shown(), 'picker'); await x.b.tap('#back'); assert.equal(await shown(), 'calls'); await x.b.tap('#back'); assert.equal(await shown(), 'sessions'); });
test('the fifth button opens settings, and mutes instead during a call', async () => {
  await x.b.sees('#corner', 'Settings'); await x.b.tap('#corner'); assert.equal(await shown(), 'settings'); await x.b.key('1'); await x.set({ zoom: ZOOM }); await x.b.sees('#corner', 'Mic live'); await x.settled(); await x.b.tap('#corner'); await x.b.sees('#corner', 'Mic muted'); assert.equal(await shown(), 'calls');
});
test('the knob tries each color scheme at once, a press finishes, and it is remembered', async () => {
  assert.equal(await theme(), 'violetdark'); await x.b.key('m'); await x.b.sees('#what', 'of 9'); for (const next of ['aquadark', 'luminousdark', 'harbor']) { await x.b.knob(1); await until(theme, next); } await x.b.knob(1); await until(theme, 'lamplight'); await x.b.knob(1); await until(theme, 'night'); await x.b.key('Enter'); assert.equal(await shown(), 'sessions'); await until(async () => x.saved.dark, 'night');
  await x.b.goto('about:blank'); await x.b.goto(x.web.page()); await until(theme, 'night'); assert.equal((await x.log('volume')).length, 0);
});
test('tapping a scheme uses it, and each card is painted in its own colors', async () => {
  await x.b.key('m'); await x.b.tap('#schemes [data-theme=night]'); await until(theme, 'night'); await until(async () => x.saved.dark, 'night'); assert.equal(await x.b.run("getComputedStyle(document.body).backgroundColor"), 'rgb(0, 0, 0)');
  const grounds = await x.b.run("[...document.querySelectorAll('#schemes button')].map(e => getComputedStyle(e).backgroundColor)"); assert.equal(new Set(grounds).size, 7, 'the three light ones are all white');
  const gap = await x.b.run("[...document.querySelectorAll('#schemes button')].map(e => e.querySelector('div').getBoundingClientRect().top - e.querySelector('b').getBoundingClientRect().bottom)"); assert.ok(gap.every(g => g >= 8), 'words and swatches have room: ' + gap);
});
test('the right scheme is there from the first paint', async () => { await x.controller.run({ do: 'setting', name: 'theme', value: 'night' }); const html = await (await fetch(x.web.page().split('#')[0])).text(); assert.match(html, /<html lang="en" data-theme="night">/); });
test('auto follows the Mac without being touched, and light and dark do not', async () => {
  await x.b.key('m'); await x.b.sees('#modes .on', 'Auto'); await x.set({ dark: false }); await until(theme, 'violet'); await x.set({ dark: true }); await until(theme, 'violetdark');
  await x.b.tap('[data-mode=light]'); await x.b.sees('#modes .on', 'Light'); await until(theme, 'violet'); await x.refresh(); assert.equal(await theme(), 'violet'); await x.b.tap('[data-mode=dark]'); await until(theme, 'violetdark'); await x.set({ dark: false }); assert.equal(await theme(), 'violetdark'); assert.equal(x.saved.mode, 'dark');
  await x.b.tap('[data-mode=auto]'); await x.b.sees('#modes .on', 'Auto'); await until(theme, 'violet');
});
test('tapping a scheme from the other mode moves the mode with it', async () => { await x.b.key('m'); await x.b.tap('#schemes [data-theme=violet]'); await until(theme, 'violet'); await x.b.sees('#modes .on', 'Light'); await x.b.tap('[data-mode=auto]'); await until(theme, 'violetdark'); });
test('Desk returns to the page you used last when Settings came from the fifth button', async () => {
  await x.b.key('4'); await x.b.key('4'); assert.equal(await shown(), 'camera'); await x.b.key('m'); assert.equal(await shown(), 'settings'); await x.b.sees('#corner.on', 'Settings'); await x.b.key('4'); assert.equal(await shown(), 'camera');
});
test('after the connection drops, the page says again which screen is open', async () => {
  await x.b.key('2'); await until(shown, 'calls'); x.sent.length = 0; x.web.server.closeAllConnections(); await until(async () => { await new Promise(r => setTimeout(r, 40)); return JSON.stringify(x.sent); }, '[{"do":"screen","name":"calls"}]');
});
test('when nothing is heard for a while the screen is covered, presses do nothing, and it comes back by itself', async () => {
  const covered = () => x.b.run("getComputedStyle(document.getElementById('boot')).display !== 'none'"), { port } = x.web.server.address(); await x.b.key('3'); await until(shown, 'music'); x.sent.length = 0;
  await x.web.close(); await x.later(16000); await until(covered, true, 6000); assert.equal(await x.b.text('#bootword'), 'Waiting for the computer'); await wait(3500); assert.equal(await x.b.run("document.getElementById('note').className"), '', 'said once'); await x.b.key('Enter'); await x.b.key('1'); await x.b.knob(1); assert.equal(await shown(), 'music');
  await x.web.listen(port); await until(covered, false, 9000); assert.deepEqual(x.sent, [{ do: 'screen', name: 'music' }], 'no late presses'); await x.b.key('1'); await until(shown, 'sessions');
});
test('a quiet Mac is not a lost one', async () => { const n = await x.b.run("new Promise(done => { const e = new EventSource('/events?k=' + encodeURIComponent(location.hash.slice(1))); e.addEventListener('beat', () => { e.close(); done('heard'); }); setTimeout(() => done('silent'), 7000); })"); assert.equal(n, 'heard'); });
test('every scheme paints the whole page in its own colors, wherever it is in the file', async () => {
  const css = await (await fetch(new URL('/themes.css', x.web.page()))).text(), want = Object.fromEntries([...css.matchAll(/\[data-theme=(\w+)\] \{([^}]*)\}/g)].map(([, name, body]) => [name, ['ground', 'accent'].map(c => body.match(new RegExp(`--${c}: (#\\w+)`))[1]).join()])); assert.equal(Object.keys(want).length, 9);
  for (const [name, colors] of Object.entries(want)) { await x.controller.run({ do: 'setting', name: 'theme', value: name }); await until(theme, name); assert.equal(await x.b.run("['ground', 'accent'].map(c => getComputedStyle(document.body).getPropertyValue('--' + c).trim()).join()"), colors, name); }
});
