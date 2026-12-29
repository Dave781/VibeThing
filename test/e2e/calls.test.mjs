// Calls, and choosing a microphone or camera.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
const x = useController({ start: '2' });

test('with no call it says so, and offers both apps', async () => {
  await x.b.sees('#callname', 'No call right now'); await x.b.tap('[data-open=zoom]'); await x.b.run('new Promise(r => setTimeout(r, 100))');
  assert.deepEqual(x.opened, ['zoom']); assert.equal((await x.log('call')).length, 0);
});
test('with no call, the help line says the first thing that needs fixing', async () => {
  const help = (want, state) => { Object.assign(x.controller.state, state); x.controller.push(); return x.b.sees('#callhelp', want); };
  await help('', {}); assert.equal(await x.b.run("document.getElementById('callhelp').offsetHeight"), 0, 'nothing to fix, so it takes no room'); await help('Add your work calendar in System Settings, Internet Accounts, to get meeting alerts.', { calendar: 'missing' }); await help('Turn on Calendars for VibeThing in System Settings, Privacy & Security, to get meeting alerts.', { calendar: 'denied' });
  await x.set({ trusted: false }); await help('Turn on System & App Protection Override for VibeThing in System Settings, Privacy & Security, to use the call buttons.', {});
});
test('muting shows as pending, then muted, from the knob and from the mute button', async () => {
  await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await x.settled(); await x.b.key('Enter'); await x.b.sees('#mic', 'Muting'); await x.b.sees('#mic', 'Muted'); await x.b.sees('#corner', 'Mic muted');
  await x.b.key('4'); await x.b.key('m'); await x.b.sees('#corner', 'Mic live'); // works from any screen
});
test('a mute made on the Mac shows up by itself', async () => { await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await x.mac.send('test.set', { values: { zoom: { ...ZOOM, muted: true } } }); await x.b.sees('#mic', 'Muted'); });
test('camera and hand buttons follow the call', async () => {
  await x.set({ zoom: ZOOM }); await x.b.sees('#cam', 'Stop camera'); await x.settled(); await x.b.tap('#cam'); await x.b.sees('#cam', 'Start camera'); await x.b.tap('#hand'); await x.b.sees('#hand', 'Lower hand');
});
test('leaving a call takes two taps, and one tap wears off', async () => {
  await x.set({ zoom: ZOOM }); await x.b.sees('#callname', 'Zoom call'); await x.settled(); await x.b.tap('#leave'); await x.b.sees('#leave', 'Tap again to leave'); await x.b.sees('#leave', 'Leave'); assert.equal((await x.log('call')).length, 0);
  await x.b.tap('#leave'); await x.b.tap('#leave'); await x.b.sees('#callname', 'No call right now');
});
test('a button the call app refuses says so and does not change', async () => { await x.set({ zoom: ZOOM, refuse: ['call'] }); await x.b.sees('#mic', 'Mic is live'); await x.settled(); await x.b.tap('#mic'); await x.b.sees('#note', 'The call app did not confirm that. Check the call window.'); await x.b.sees('#mic', 'Mic is live'); });
test('a microphone can be picked with the knob', async () => {
  await x.b.tap('[data-pick=mic]'); await x.b.sees('#pickname', 'Choose a microphone'); await x.b.sees('#choices .on b', 'Desk mic'); await x.b.knob(1); await x.b.sees('#choices .on b', 'Laptop mic');
  await x.b.key('Enter'); await x.b.sees('#micname', 'Laptop mic'); assert.equal((await x.log('volume')).length, 0, 'the knob did not change the volume');
});
test('a camera can be picked by touch during a Zoom call only', async () => {
  await x.b.sees('#cameraname', 'In Zoom calls only'); await x.b.tap('[data-pick=camera]'); assert.equal(await x.b.run("document.getElementById('picker').className"), '');
  await x.set({ zoom: ZOOM }); await x.b.sees('#cameraname', 'Desk camera'); await x.b.tap('[data-pick=camera]'); await x.b.sees('#pickname', 'Choose a camera'); await x.b.tap('#choices button:nth-child(2)'); await x.b.sees('#cameraname', 'Laptop camera');
  // picking one that is already on still tells Zoom, because another app may be the one using it
  await x.b.tap('[data-pick=camera]'); await x.b.tap('#choices button:nth-child(2)'); await x.b.sees('#cameraname', 'Laptop camera'); assert.equal((await x.log('camera.use')).length, 2);
});
test('the back button closes the picker without choosing', async () => { await x.b.tap('[data-pick=mic]'); await x.b.knob(1); await x.b.key('Escape'); await x.b.sees('#what', 'Volume'); assert.equal(await x.b.run("document.querySelector('section.on').id"), 'calls'); assert.equal((await x.log('mic.use')).length, 0); });
test('a press on the fifth button just as a call starts never touches the mic', async () => {
  for (const press of [() => x.b.key('m'), () => x.b.tap('#corner')]) { await x.set({ zoom: { running: true, inCall: false } }); await x.b.sees('#corner', 'Settings'); await x.settled(); await x.set({ zoom: { ...ZOOM, muted: true } }); await x.b.sees('#corner', 'Mic muted'); await press(); await x.b.sees('#note', 'That button is your mic now.'); }
  await new Promise(r => setTimeout(r, 300)); assert.equal((await x.log('call')).length, 0); assert.equal(await x.b.text('#corner'), 'Mic muted'); await x.settled(); await x.b.key('m'); await x.b.sees('#corner', 'Mic live');
});
