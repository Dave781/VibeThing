// Stands in for Spotify's sign-in and Web API. Pass `fetch` to createSpotify. `on` overrides one answer.
const json = (body, status = 200, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers });
export function fakeSpotify() {
  const f = { log: [], on: {}, playing: true, liked: false, tokens: 0, playlist: null,
    device: { id: 'd1', name: 'This Mac', type: 'Computer', is_active: true, is_restricted: false, volume_percent: 40, supports_volume: true },
    item: { type: 'track', uri: 'spotify:track:one', name: 'First song', artists: [{ name: 'Band A' }, { name: 'Band B' }], album: { images: [{ url: 'https://i.scdn.co/image/big', width: 640 }, { url: 'https://i.scdn.co/image/small', width: 300 }] } } };
  const others = [{ id: 'd2', name: 'Kitchen', type: 'Speaker', is_active: false, is_restricted: false, volume_percent: 30, supports_volume: true }, { id: 'd3', name: 'Locked TV', type: 'TV', is_restricted: true }];
  const routes = {
    'POST /api/token': q => json({ access_token: 'access' + ++f.tokens, expires_in: 3600, ...(q.body.get('grant_type') === 'authorization_code' && { refresh_token: 'refresh1' }) }),
    'GET /v1/me/player': () => f.item ? json({ is_playing: f.playing, item: f.item, device: f.device }) : json(null, 204),
    'GET /v1/me/library/contains': () => json([f.liked]), 'PUT /v1/me/library': () => { f.liked = true; return json(null); }, 'DELETE /v1/me/library': () => { f.liked = false; return json(null); },
    'GET /v1/me/player/devices': () => json({ devices: [f.device, ...others.filter(d => d.id !== f.device.id)] }), 'GET /v1/me/playlists': () => json({ items: [{ id: 'p1', uri: 'spotify:playlist:p1', name: 'Focus' }, null, { id: 'p2', uri: 'spotify:playlist:p2', name: 'Drive' }] }),
    'PUT /v1/me/player/play': q => { f.playing = true; if (q.body?.context_uri) f.playlist = q.body.context_uri; return json(null, 204); }, 'PUT /v1/me/player/pause': () => { f.playing = false; return json(null, 204); },
    'POST /v1/me/player/next': () => { f.item = { ...f.item, uri: 'spotify:track:two', name: 'Second song' }; return json(null, 204); }, 'POST /v1/me/player/previous': () => json(null, 204),
    'PUT /v1/me/player/volume': q => { f.device.volume_percent = Number(q.query.get('volume_percent')); return json(null, 204); }, 'PUT /v1/me/player': q => { f.device = others.find(d => d.id === q.body.device_ids[0]); return json(null, 204); },
  };
  f.fetch = async (url, { method = 'GET', headers = {}, body } = {}) => {
    const u = new URL(url), key = `${method} ${u.pathname}`, q = { key, query: u.searchParams, headers, body: typeof body === 'string' ? JSON.parse(body) : body }; f.log.push(q);
    if (u.hostname === 'i.scdn.co') return new Response('art', { headers: { 'content-type': 'image/jpeg' } });
    return (f.on[key] ?? routes[key] ?? (() => json({ error: { message: 'no such route ' + key } }, 404)))(q);
  };
  f.answer = json; f.count = key => f.log.filter(x => x.key === key).length;
  return f;
}
export const fakeVault = (secret = null) => ({ secret, async get() { return this.secret; }, async set(s) { this.secret = s; }, async clear() { this.secret = null; } });
