import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSpotify, isArtUrl, isClientId } from '../../lib/spotify.mjs';
import { fakeSpotify, fakeVault } from '../fakes/spotify.mjs';

const CLIENT = 'a'.repeat(32), REDIRECT = 'http://127.0.0.1:8790/spotify/callback';
async function setup({ secret = 'refresh0' } = {}) {
  let time = 1e12; const api = fakeSpotify(), vault = fakeVault(secret), s = createSpotify({ clientId: CLIENT, redirect: REDIRECT, vault, fetch: api.fetch, now: () => time }); await s.init();
  return { api, vault, s, advance: ms => { time += ms; } };
}
const signIn = s => Object.fromEntries(new URL(s.signInUrl()).searchParams);

test('sign-in uses PKCE, saves only the refresh token, and asks for no secret', async () => {
  const { api, vault, s } = await setup({ secret: null }); assert.equal(s.state.connected, false); const q = signIn(s);
  assert.equal(q.code_challenge_method, 'S256'); assert.equal(q.redirect_uri, REDIRECT); assert.equal(await s.finishSignIn({ code: 'c', state: q.state }), null);
  const sent = api.log.find(x => x.key === 'POST /api/token').body; assert.equal(sent.get('client_secret'), null);
  assert.equal(crypto.createHash('sha256').update(sent.get('code_verifier')).digest('base64url'), q.code_challenge); assert.equal(vault.secret, 'refresh1'); assert.equal(s.state.connected, true);
});
test('a sign-in we did not start, an old one, a repeat, and a refusal are all rejected', async () => {
  const { s, advance, api } = await setup({ secret: null }); assert.match(await s.finishSignIn({ code: 'c', state: 'x' }), /did not start here/);
  let q = signIn(s); assert.match(await s.finishSignIn({ code: 'c', state: q.state.slice(1) + 'x' }), /did not start here/); advance(11 * 60e3); assert.match(await s.finishSignIn({ code: 'c', state: q.state }), /old/);
  q = signIn(s); assert.equal(await s.finishSignIn({ error: 'access_denied', state: q.state }), 'Spotify was not connected.'); assert.match(await s.finishSignIn({ code: 'c', state: q.state }), /did not start here/, 'one use only');
  assert.equal(api.log.length, 0); assert.equal(s.state.connected, false);
});
test('the access token is reused, refreshed once when it expires, and a replacement is saved', async () => {
  const { api, s, vault, advance } = await setup(); await s.poll(); await s.poll(); assert.equal(api.tokens, 1); advance(3600e3);
  api.on['POST /api/token'] = () => { api.tokens++; return api.answer({ access_token: 'new', expires_in: 3600, refresh_token: 'refresh2' }); }; await Promise.all([s.poll(), s.poll()]); assert.equal(api.tokens, 2, 'one refresh for two requests'); assert.equal(vault.secret, 'refresh2');
});
test('an expired sign-in is forgotten and explained, but a bad connection keeps it', async () => {
  const { api, s, vault } = await setup(); api.on['POST /api/token'] = () => api.answer({ error: 'server_error' }, 503); await assert.rejects(s.poll()); assert.equal(vault.secret, 'refresh0'); assert.equal(s.state.connected, true);
  api.on['POST /api/token'] = () => api.answer({ error: 'invalid_grant' }, 400); await assert.rejects(s.poll()); assert.equal(vault.secret, null); assert.equal(s.state.connected, false); assert.equal(s.state.problem, 'Sign in to Spotify again');
});
test('a rejected access token is replaced once and the request repeated', async () => { const { api, s } = await setup(); let n = 0; api.on['GET /v1/me/player'] = () => n++ ? api.answer(null, 204) : api.answer({ error: {} }, 401); await s.poll(); assert.equal(n, 2); assert.equal(api.tokens, 2); });
test('it stops asking when Spotify says to wait', async () => {
  const { api, s, advance } = await setup(); api.on['GET /v1/me/player'] = () => api.answer({ error: { message: 'slow down' } }, 429, { 'retry-after': '30' }); await assert.rejects(s.poll()); await assert.rejects(s.poll()); assert.equal(api.count('GET /v1/me/player'), 1);
  delete api.on['GET /v1/me/player']; advance(31e3); await s.poll(); assert.equal(s.state.track.title, 'First song');
});
test('playback shows the track, and nothing playing clears it', async () => {
  const { api, s } = await setup(); await s.poll(); assert.deepEqual(s.state.track, { uri: 'spotify:track:one', title: 'First song', artist: 'Band A, Band B', art: 'https://i.scdn.co/image/small', liked: false });
  await s.poll(); assert.equal(api.count('GET /v1/me/library/contains'), 1, 'liked is checked once per track'); api.item = null; await s.poll(); assert.equal(s.state.track, null); assert.equal(s.state.playing, false);
});
test('like, playlists, and devices use the current endpoints', async () => {
  const { api, s } = await setup(); await s.poll(); assert.equal(await s.commands.like(), null); assert.equal(s.state.track.liked, true); assert.equal(api.log.at(-1).query.get('uris'), 'spotify:track:one'); await s.commands.like(); assert.equal(api.liked, false);
  await s.commands.lists(); assert.deepEqual(s.state.playlists.map(p => p.name), ['Focus', 'Drive']); assert.deepEqual(s.state.devices.map(d => d.name), ['This Mac', 'Kitchen'], 'restricted devices are left out');
  await s.commands.playlist({ id: 'p2' }); assert.equal(api.playlist, 'spotify:playlist:p2'); await s.commands.device({ id: 'd2' }); assert.equal(api.device.name, 'Kitchen');
});
test('failures are explained in plain words', async () => {
  const { api, s } = await setup(); const fail = (status, reason) => { api.on['POST /v1/me/player/next'] = () => api.answer({ error: { message: 'x', reason } }, status); return s.commands.next(); };
  assert.match(await fail(403, 'PREMIUM_REQUIRED'), /Premium/); assert.match(await fail(404, 'NO_ACTIVE_DEVICE'), /Pick a Spotify device/); assert.match(await fail(500), /did not respond/);
});
test('fast knob turns send only the final volume', async () => {
  const { api, s } = await setup(); await s.poll(); for (let i = 0; i < 6; i++) await s.commands.volume({ step: 4 }); assert.equal(s.state.device.volume, 64); assert.equal(api.count('PUT /v1/me/player/volume'), 0);
  await new Promise(r => setTimeout(r, 380)); assert.equal(api.count('PUT /v1/me/player/volume'), 1); assert.equal(api.device.volume_percent, 64);
});
test('only real Client IDs and Spotify pictures are accepted', () => {
  assert.ok(isClientId(CLIENT)); for (const x of ['', 'a'.repeat(31), 'g'.repeat(32), null, {}]) assert.ok(!isClientId(x));
  assert.ok(isArtUrl('https://i.scdn.co/image/x')); for (const x of ['http://i.scdn.co/x', 'https://scdn.co.evil.example/x', 'https://127.0.0.1/x', 'file:///etc/passwd', null]) assert.ok(!isArtUrl(x), String(x));
});
