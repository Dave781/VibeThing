// Calls, and choosing a microphone or camera.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
const x = useController({ start: '2' });

test('with no call it says so, offers both apps, and the mute button explains itself', async () => {
  await x.b.sees('#callname', 'No call right now'); await x.b.tap('[data-open=zoom]'); await x.b.key('m'); await x.b.sees('#note', 'You are not in a call.');
  assert.deepEqual(x.opened, ['us.zoom.xos']); assert.equal((await x.log('call')).length, 0);
});
test('muting shows as pending, then muted, from the knob and from the mute button', async () => {
  await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await x.b.key('Enter'); await x.b.sees('#mic', 'Muting'); await x.b.sees('#mic', 'Muted'); await x.b.sees('#micflag', 'Mic muted');
  await x.b.key('4'); await x.b.key('m'); await x.b.sees('#micflag', 'Mic live'); // works from any screen
});
test('a mute made on the Mac shows up by itself', async () => { await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await x.mac.send('test.set', { values: { zoom: { ...ZOOM, muted: true } } }); await x.b.sees('#mic', 'Muted'); });
test('camera and hand buttons follow the call', async () => {
  await x.set({ zoom: ZOOM }); await x.b.sees('#cam', 'Stop camera'); await x.b.tap('#cam'); await x.b.sees('#cam', 'Start camera'); await x.b.tap('#hand'); await x.b.sees('#hand', 'Lower hand');
});
test('leaving a call takes two taps, and one tap wears off', async () => {
  await x.set({ zoom: ZOOM }); await x.b.sees('#callname', 'Zoom call'); await x.b.tap('#leave'); await x.b.sees('#leave', 'Tap again to leave'); await x.b.sees('#leave', 'Leave'); assert.equal((await x.log('call')).length, 0);
  await x.b.tap('#leave'); await x.b.tap('#leave'); await x.b.sees('#callname', 'No call right now');
});
test('a button the call app refuses says so and does not change', async () => { await x.set({ zoom: ZOOM, refuse: ['call'] }); await x.b.sees('#mic', 'Mic is live'); await x.b.tap('#mic'); await x.b.sees('#note', 'The call app did not confirm that. Check the call window.'); await x.b.sees('#mic', 'Mic is live'); });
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
test('the back button closes the picker without choosing', async () => { await x.b.tap('[data-pick=mic]'); await x.b.knob(1); await x.b.key('Escape'); await x.b.sees('#what', 'Volume'); assert.equal((await x.log('mic.use')).length, 0); });
