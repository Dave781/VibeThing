// Music with Spotify connected, against a fake Spotify.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController } from './setup.mjs';
const x = useController({ start: '3', spotify: true });

test('it shows the track, where it is playing, and its picture', async () => { await x.b.sees('#title', 'First song'); await x.b.sees('#artist', 'Band A, Band B'); await x.b.sees('#source', 'Spotify on This Mac'); await x.b.sees('#play', 'Pause');
  assert.equal(await x.b.run("fetch(getComputedStyle(document.getElementById('art')).backgroundImage.slice(5, -2)).then(r => r.text())"), 'art'); });
test('the buttons control Spotify, not the media keys', async () => { await x.b.sees('#play', 'Pause'); await x.b.key('Enter'); await x.b.sees('#play', 'Play'); await x.b.tap('[data-media=next]'); await x.b.sees('#title', 'Second song'); assert.equal((await x.log('media')).length, 0); });
test('a song can be liked and unliked', async () => { await x.b.sees('#like', 'Like'); await x.b.tap('#like'); await x.b.sees('#like', 'Liked'); assert.equal(x.api.liked, true); await x.b.tap('#like'); await x.b.sees('#like', 'Like'); });
test('a playlist can be picked with the knob', async () => { await x.b.tap('[data-pick=playlist]'); await x.b.sees('#pickname', 'Play a playlist'); await x.b.sees('#choices .on b', 'Focus'); await x.b.knob(1); await x.b.key('Enter'); await x.b.sees('#title', 'First song'); await x.b.run("new Promise(r => setTimeout(r, 150))"); assert.equal(x.api.playlist, 'spotify:playlist:p2'); });
test('moving to another speaker makes the knob control that speaker', async () => {
  await x.b.sees('#value', '50'); await x.b.tap('[data-pick=device]'); await x.b.sees('#pickname', 'Play on'); await x.b.tap('#choices button:nth-child(2)'); await x.b.sees('#source', 'Spotify on Kitchen'); await x.b.sees('#what', 'Spotify volume'); await x.b.sees('#value', '30');
  await x.b.knob(1); await x.b.sees('#value', '32'); await x.b.run("new Promise(r => setTimeout(r, 450))"); assert.equal(x.api.device.volume_percent, 32); assert.equal((await x.log('volume')).length, 0);
});
test('a Spotify problem is explained on the screen', async () => { x.api.on['POST /v1/me/player/next'] = () => x.api.answer({ error: { message: 'x', reason: 'PREMIUM_REQUIRED' } }, 403); await x.b.tap('[data-media=next]'); await x.b.sees('#note', 'Spotify needs a Premium account for that.'); });
