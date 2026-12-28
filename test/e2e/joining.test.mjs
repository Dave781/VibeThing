// Joining a call: the screen jumps once, and nothing pressed at that moment reaches the call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
const x = useController();
const shown = () => x.b.run("document.querySelector('section.on').id");
const until = async (f, want) => { let got; for (let i = 0; i < 100; i++) { got = await f(); if (got === want) return; await new Promise(r => setTimeout(r, 20)); } assert.equal(got, want); };
const TEAMS = { running: true, inCall: true, muted: true, camera: false }, NONE = { running: true, inCall: false };
test('joining a Zoom or Teams call opens its controls from any screen, and back returns to where you were', async () => {
  await x.b.key('3'); await x.set({ zoom: ZOOM }); await x.b.sees('#callname', 'Zoom call'); assert.equal(await shown(), 'calls'); await x.b.key('Escape'); assert.equal(await shown(), 'music');
  await x.set({ zoom: NONE }); await x.set({ teams: TEAMS }); await x.b.sees('#callname', 'Teams call'); assert.equal(await shown(), 'calls');
});
test('it jumps only once per call, even if the call blinks out for a moment', async () => {
  await x.set({ zoom: ZOOM }); await until(shown, 'calls'); await x.b.key('1'); await x.set({ zoom: { ...ZOOM, muted: true } }); await x.b.sees('#corner', 'Mic muted'); assert.equal(await shown(), 'sessions');
  await x.set({ zoom: NONE }); await x.b.sees('#corner', 'Settings'); await x.set({ zoom: ZOOM }); await x.b.sees('#corner', 'Mic live'); assert.equal(await shown(), 'sessions', 'the same call');
  await x.set({ zoom: NONE }); await x.b.sees('#corner', 'Settings'); await x.later(11000); await x.set({ zoom: ZOOM }); await until(shown, 'calls');
});
test('a press already on its way when the screen jumps never touches the call', async () => {
  await x.set({ zoom: { ...ZOOM, muted: true } }); await until(shown, 'calls'); await x.b.key('Enter'); await x.b.sees('#note', 'Your call just started. Press again.'); for (const b of ['#mic', '#cam', '#hand']) await x.b.tap(b); await x.b.tap('#leave'); await x.b.tap('#leave');
  await new Promise(r => setTimeout(r, 300)); assert.equal((await x.log('call')).length, 0); await x.settled(); await x.b.key('Enter'); await x.b.sees('#mic', 'Mic is live');
});
test('starting up during a call opens on the call', async () => { await x.set({ zoom: ZOOM }); await x.b.goto('about:blank'); await x.b.goto(x.web.page()); await x.b.sees('#callname', 'Zoom call'); assert.equal(await shown(), 'calls'); });
test('a call ending does not move you', async () => { await x.set({ zoom: ZOOM }); await until(shown, 'calls'); await x.set({ zoom: NONE }); await x.b.sees('#callname', 'No call right now'); assert.equal(await shown(), 'calls'); });
test('moving straight from one call to another guards the mic again', async () => {
  await x.set({ zoom: ZOOM }); await until(shown, 'calls'); await x.settled(); await x.set({ zoom: NONE, teams: TEAMS }); await x.b.sees('#callname', 'Teams call'); await x.b.key('Enter'); await x.b.sees('#note', 'Your call just started. Press again.'); assert.equal((await x.log('call')).length, 0);
});
test('a finger that lands as a call starts, and lifts later, never touches the mic', async () => {
  await x.set({ zoom: { ...ZOOM, muted: true } }); await x.b.sees('#mic', 'Muted'); await x.b.touch('Start', await x.b.run('(r => [r.x + r.width / 2, r.y + r.height / 2])(mic.getBoundingClientRect())')); await x.settled(); await x.b.touch('End');
  await x.b.sees('#note', 'Your call just started. Press again.'); assert.equal((await x.log('call')).length, 0);
});
test('holding the knob down is one press, even after the mic button was clicked', async () => {
  await x.set({ zoom: ZOOM }); await until(shown, 'calls'); await x.settled(); await x.b.run("mic.focus()"); await x.b.hold('Enter', 6); await x.b.sees('#mic', 'Muted'); await new Promise(r => setTimeout(r, 400)); assert.equal((await x.log('call')).length, 1); assert.equal(await x.b.text('#mic'), 'Muted');
});
