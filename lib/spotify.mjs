// Controls Spotify through its Web API for one person. Sign-in uses PKCE, so there is no client secret to keep.
import crypto from 'node:crypto';

const ACCOUNTS = 'https://accounts.spotify.com', API = 'https://api.spotify.com/v1', SIGN_IN_MS = 10 * 60e3;
export const SCOPES = 'user-read-playback-state user-read-currently-playing user-modify-playback-state playlist-read-private user-library-read user-library-modify';
export const isClientId = id => typeof id === 'string' && /^[0-9a-f]{32}$/i.test(id);
export const isArtUrl = u => { try { const { protocol, hostname } = new URL(u); return protocol === 'https:' && /(^|\.)(scdn\.co|spotifycdn\.com)$/.test(hostname); } catch { return false; } };
const same = (a, b) => typeof a === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function createSpotify({ clientId = null, redirect, vault, fetch = globalThis.fetch, now = Date.now, onChange = () => {} }) {
  const state = { configured: isClientId(clientId), connected: false, problem: null, playing: false, track: null, device: null, playlists: [], devices: [] };
  let refresh = null, access = null, expires = 0, signIn = null, waitUntil = 0, refreshing = null, listsAt = 0, volumeTimer = null;
  const change = patch => { Object.assign(state, patch); onChange(); };
  const idle = { playing: false, track: null, device: null };

  async function tokenCall(body) {
    const r = await fetch(`${ACCOUNTS}/api/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId, ...body }), signal: AbortSignal.timeout(10000) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error_description || j.error || `Spotify sign-in answered ${r.status}`), { code: j.error });
    access = j.access_token; expires = now() + (j.expires_in - 60) * 1000;
    if (j.refresh_token && j.refresh_token !== refresh) { refresh = j.refresh_token; await vault.set(refresh); } // Spotify may replace it, and then the old one stops working
  }
  async function forget(problem) { refresh = access = null; expires = 0; await vault.clear(); change({ connected: false, problem, ...idle }); }
  async function token() {
    if (access && now() < expires) return access;
    refreshing ??= tokenCall({ grant_type: 'refresh_token', refresh_token: refresh }).finally(() => { refreshing = null; });
    try { await refreshing; } catch (e) { if (e.code === 'invalid_grant') await forget('Sign in to Spotify again'); throw e; } // other failures keep the sign-in and try later
    return access;
  }
  async function api(method, path, { query, body } = {}, retried = false) {
    if (!refresh) throw new Error('not signed in'); if (now() < waitUntil) throw new Error('Spotify asked for a pause');
    const r = await fetch(`${API}${path}${query ? '?' + new URLSearchParams(query) : ''}`, { method, headers: { authorization: `Bearer ${await token()}`, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    if (r.status === 401 && !retried) { access = null; return api(method, path, { query, body }, true); }
    const text = await r.text(); let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* some commands answer with plain text */ }
    if (r.status === 429) { const quota = /QUOTA_EXCEEDED/.test(text); waitUntil = now() + (quota ? 3600 : Math.max(1, Number(r.headers.get('retry-after')) || 5)) * 1000; throw new Error(quota ? 'Spotify daily limit reached' : 'Spotify asked for a pause'); }
    if (!r.ok) throw Object.assign(new Error(j?.error?.message || `Spotify answered ${r.status}`), { status: r.status, reason: j?.error?.reason });
    return j;
  }
  // Says why in words for the screen, or null when it worked.
  async function attempt(job) {
    try { await job(); return null; } catch (e) {
      if (e.reason === 'PREMIUM_REQUIRED') return 'Spotify needs a Premium account for that.';
      if (e.reason === 'NO_ACTIVE_DEVICE' || e.status === 404) return 'Pick a Spotify device first.';
      return state.problem ? state.problem + '.' : 'Spotify did not respond. Try again.';
    }
  }

  async function poll() {
    if (!refresh) return;
    const p = await api('GET', '/me/player', { query: { additional_types: 'track,episode' } });
    if (!p?.item) return change({ ...idle, problem: null });
    const i = p.item, album = i.album ?? i.show, uri = i.uri, before = state.track;
    const track = { uri, title: i.name, artist: i.artists?.map(a => a.name).join(', ') ?? i.show?.name ?? '', art: (i.images ?? album?.images ?? []).find(x => x.width <= 320)?.url ?? (i.images ?? album?.images)?.[0]?.url ?? null, liked: before?.uri === uri ? before.liked : null };
    change({ playing: p.is_playing, track, problem: null, device: p.device && { id: p.device.id, name: p.device.name, computer: p.device.type === 'Computer', volume: volumeTimer ? state.device?.volume : p.device.volume_percent, canSetVolume: !!p.device.supports_volume } });
    if (track.liked === null) { const [liked] = await api('GET', '/me/library/contains', { query: { uris: uri } }); if (state.track?.uri === uri) change({ track: { ...state.track, liked } }); }
  }
  const soon = () => { setTimeout(() => poll().catch(() => {}), 400).unref?.(); };

  const commands = {
    play: () => attempt(async () => { const on = state.playing; await api('PUT', on ? '/me/player/pause' : '/me/player/play'); change({ playing: !on }); soon(); }),
    next: () => attempt(async () => { await api('POST', '/me/player/next'); soon(); }),
    previous: () => attempt(async () => { await api('POST', '/me/player/previous'); soon(); }),
    like: () => attempt(async () => { const t = state.track; if (!t) return; await api(t.liked ? 'DELETE' : 'PUT', '/me/library', { query: { uris: t.uri } }); if (state.track?.uri === t.uri) change({ track: { ...state.track, liked: !t.liked } }); }),
    playlist: ({ id }) => attempt(async () => { const p = state.playlists.find(x => x.id === id); if (!p) throw new Error('unknown playlist'); await api('PUT', '/me/player/play', { body: { context_uri: p.uri } }); soon(); }),
    device: ({ id }) => attempt(async () => { if (!state.devices.some(d => d.id === id)) throw new Error('unknown device'); await api('PUT', '/me/player', { body: { device_ids: [id], play: state.playing } }); soon(); }),
    // The knob turns fast, so only the latest volume is sent, at most about three times a second.
    volume: async ({ step }) => {
      const d = state.device; if (!d?.canSetVolume) return 'This speaker has no volume control.';
      change({ device: { ...d, volume: Math.max(0, Math.min(100, d.volume + step)) } });
      volumeTimer ??= setTimeout(() => { const v = state.device?.volume; attempt(() => api('PUT', '/me/player/volume', { query: { volume_percent: v } })).finally(() => { volumeTimer = null; }); }, 300);
      return null;
    },
    // Fresh lists for the pickers.
    lists: () => attempt(async () => {
      const devices = (await api('GET', '/me/player/devices')).devices.filter(d => d.id && !d.is_restricted).map(d => ({ id: d.id, name: d.name, current: d.is_active })); change({ devices });
      if (now() - listsAt > SIGN_IN_MS || !state.playlists.length) { const { items } = await api('GET', '/me/playlists', { query: { limit: 30 } }); listsAt = now(); change({ playlists: items.filter(Boolean).map(p => ({ id: p.id, uri: p.uri, name: p.name })) }); }
    }),
  };

  return {
    state, poll, commands,
    async init() { if (!state.configured) return; refresh = await vault.get(); change({ connected: !!refresh }); },
    setClientId(id) { if (!isClientId(id)) return false; clientId = id; change({ configured: true }); return true; },
    signInUrl() {
      const verifier = crypto.randomBytes(64).toString('base64url'); signIn = { verifier, state: crypto.randomBytes(24).toString('base64url'), at: now() };
      return `${ACCOUNTS}/authorize?` + new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirect, scope: SCOPES, state: signIn.state, code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url') });
    },
    async finishSignIn({ code, state: given, error }) {
      const s = signIn; if (!s || now() - s.at > SIGN_IN_MS || !same(given, s.state)) return 'That sign-in link is old or did not start here. Start again from the Car Thing.';
      signIn = null; if (error || !code) return 'Spotify was not connected.';
      try { await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: s.verifier }); } catch (e) { return `Spotify refused the sign-in: ${e.message}`; }
      change({ connected: true, problem: null }); poll().catch(() => {}); return null;
    },
    signOut: () => forget(null),
  };
}
