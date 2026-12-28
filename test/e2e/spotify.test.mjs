// Music with Spotify connected, against a fake Spotify. The second press of the Music button is what switches to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController } from './setup.mjs';
const x = useController({ start: '33', spotify: true });
const until = async (f, want) => { let got; for (let i = 0; i < 100; i++) { got = await f(); if (got === want) return; await new Promise(r => setTimeout(r, 20)); } assert.equal(got, want); }, sent = what => x.sent.filter(q => q.do === what);

test('Music opens on this computer every time, and the same button or a tap switches to Spotify and back', async () => {
  const side = () => x.b.run("document.querySelector('#sources .on').dataset.source"); await until(side, 'spotify'); await x.b.key('3'); await until(side, 'computer'); await x.b.tap('[data-source=spotify]'); await until(side, 'spotify'); await x.b.sees('#title', 'First song');
  await x.b.key('1'); await x.b.key('3'); await until(side, 'computer'); await x.b.tap('[data-source=spotify]'); await x.b.key('2'); await x.b.key('Escape'); await until(side, 'computer'); await x.b.key('Escape'); assert.equal(await x.b.run("document.querySelector('section.on').id"), 'sessions', 'switching is not a step back');
});
test('this computer is controlled on its own, whatever Spotify is doing on another speaker', async () => {
  x.api.device = { ...x.api.device, id: 'd2', name: 'Kitchen', type: 'Speaker', volume_percent: 30 }; await x.spotify.poll(); await x.b.sees('#what', 'Spotify volume'); await x.b.key('3'); await x.b.sees('#what', 'Volume'); await x.b.sees('#value', '50'); await x.b.sees('#title', 'Nothing playing');
  x.web.setMedia({ playing: true, title: 'Morning radio', artist: 'A station', app: 'Browser' }); await x.b.sees('#title', 'Morning radio'); await x.b.sees('#source', 'Browser'); await x.b.sees('#press', 'Press to pause'); await x.b.knob(1); await x.b.sees('#value', '52'); await x.b.tap('[data-media=next]'); await x.b.key('Enter');
  await until(() => sent('media').length, 2); assert.deepEqual(sent('media'), [{ do: 'media', key: 'next' }, { do: 'media', key: 'play' }]); assert.deepEqual(sent('volume'), [{ do: 'volume', step: 2 }]); assert.equal(x.api.device.volume_percent, 30); assert.equal(x.api.item.name, 'First song');
});

test('it shows the track, where it is playing, and its picture', async () => { await x.b.sees('#title', 'First song'); await x.b.sees('#artist', 'Band A, Band B'); await x.b.sees('#source', 'Spotify on This Mac'); await x.b.sees('#play', 'Pause');
  assert.equal(await x.b.run("fetch(getComputedStyle(document.getElementById('art')).backgroundImage.slice(5, -2)).then(r => r.text())"), 'art'); });
test('the buttons control Spotify, not the media keys', async () => { await x.b.sees('#play', 'Pause'); await x.b.key('Enter'); await x.b.sees('#play', 'Play'); await x.b.tap('[data-media=next]'); await x.b.sees('#title', 'Second song'); assert.equal((await x.log('media')).length, 0); assert.deepEqual(sent('media'), [{ do: 'media', key: 'play', on: 'spotify' }, { do: 'media', key: 'next', on: 'spotify' }]); });
test('a song can be liked and unliked', async () => { await x.b.sees('#like', 'Like'); await x.b.tap('#like'); await x.b.sees('#like', 'Liked'); assert.equal(x.api.liked, true); await x.b.tap('#like'); await x.b.sees('#like', 'Like'); });
test('a playlist can be picked with the knob', async () => { await x.b.tap('[data-pick=playlist]'); await x.b.sees('#pickname', 'Play a playlist'); await x.b.sees('#choices .on b', 'Focus'); await x.b.knob(1); await x.b.key('Enter'); await x.b.sees('#title', 'First song'); await x.b.run("new Promise(r => setTimeout(r, 150))"); assert.equal(x.api.playlist, 'spotify:playlist:p2'); });
test('moving to another speaker makes the knob control that speaker', async () => {
  await x.b.sees('#value', '50'); await x.b.knob(1); await x.b.sees('#value', '52'); await x.b.tap('[data-pick=device]'); await x.b.sees('#pickname', 'Play on'); await x.b.tap('#choices button:nth-child(2)'); await x.b.sees('#source', 'Spotify on Kitchen'); await x.b.sees('#what', 'Spotify volume'); await x.b.sees('#value', '30');
  await x.b.knob(1); await x.b.sees('#value', '32'); await x.b.run("new Promise(r => setTimeout(r, 450))"); assert.equal(x.api.device.volume_percent, 32); assert.deepEqual(sent('volume'), [{ do: 'volume', step: 2 }, { do: 'volume', step: 2, on: 'spotify' }]); assert.deepEqual((await x.log('volume')).map(q => q.value), [52]);
});
test('a Spotify problem is explained on the screen', async () => { x.api.on['POST /v1/me/player/next'] = () => x.api.answer({ error: { message: 'x', reason: 'PREMIUM_REQUIRED' } }, 403); await x.b.tap('[data-media=next]'); await x.b.sees('#note', 'Spotify needs a Premium account for that.'); });
