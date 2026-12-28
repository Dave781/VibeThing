// The controller's state and every action the page may ask for. No I/O of its own: helpers are passed in.
const HOLD_MS = 900; // after a change, ignore stale readings of the same thing so the dial does not jump back
const CONFIRM_MS = 3000;
const CALL_FIELD = { mic: 'muted', cam: 'camera', hand: 'hand', leave: 'inCall' };
const MEDIA_KEY = { play: 16, next: 17, previous: 18 };
const WEBCAM = ['zoom', 'autofocus', 'focus', 'brightness', 'contrast', 'autowhite'];
export const APPS = { zoom: 'us.zoom.xos', teams: 'com.microsoft.teams2' };
export class BadRequest extends Error {}

export function clamp(value, low, high) {
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n)) throw new BadRequest('expected a number');
  return Math.max(low, Math.min(high, Math.round(n)));
}

export function createController({ hw, calls, openApp, openUrl = async () => {}, sessions = null, spotify = null, connectSpotify = async () => {}, now = Date.now, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  const state = { output: {}, input: {}, litra: {}, camera: {}, devices: { mics: [], cameras: [] }, zoom: {}, teams: {}, trusted: true, media: {}, pending: {}, sessions: [], spotify: spotify ? spotify.state : {} };
  const listeners = new Set(), heldUntil = {};
  let lastSent = '', screen = 'sessions', urls = new Map(), lastTeams = -Infinity, lastHand = -Infinity, queue = Promise.resolve();

  const hold = k => { heldUntil[k] = now() + HOLD_MS; }, held = k => now() < (heldUntil[k] ?? 0);
  function push() { const s = JSON.stringify(state); if (s !== lastSent) { lastSent = s; for (const f of listeners) f(s); } }
  const activeCall = () => state.zoom.inCall ? 'zoom' : state.teams.inCall ? 'teams' : null;

  const poll = {
    async hardware() { const s = await hw.send('status'); if (!s) return; for (const k of ['output', 'input', 'litra']) if (!held(k)) state[k] = s[k]; sessions?.setFront(s.front); push(); },
    async sessions() {
      const list = await sessions.read(); urls = new Map(list.map(s => [s.id, s]));
      state.sessions = list.map(({ url, at, earlier, ...s }) => ({ ...s, earlier: earlier.length })); push();
    },
    async devices() { const d = await hw.send('devices'); if (d && !held('devices')) { state.devices = d; push(); } },
    async webcam() { if (screen !== 'camera' || held('camera')) return; const c = await hw.send('camera'); if (c && !held('camera')) { state.camera = c; push(); } },
    // value bits: 1 = search the Teams window (slow), 2 = check Zoom's raised hand. Zoom's mute and camera are always read.
    async calls(force = 0) {
      const t = now(); let value = force;
      if (state.teams.inCall || (!state.zoom.inCall && t - lastTeams > 6000)) value |= 1;
      if (state.zoom.inCall && t - lastHand > 2000) value |= 2;
      if (value & 1) lastTeams = t; if (value & 2) lastHand = t;
      const s = await calls.send('calls', { value }); if (s) { Object.assign(state, s); push(); }
    },
  };

  // Call buttons run one at a time and show as pending until the app itself reports the change.
  const inOrder = job => { const p = queue.then(job); queue = p.catch(() => {}); return p; };
  async function pending(name, job) { state.pending = { [name]: true }; push(); try { return await job(); } finally { state.pending = {}; push(); } }
  async function pressCall(what) {
    const app = activeCall(); if (!app) return false;
    const field = CALL_FIELD[what], was = state[app][field];
    return pending(what, async () => {
      if (!await calls.send('call', { app, what })) return false;
      for (const end = now() + CONFIRM_MS; now() < end && state[app][field] === was;) { await sleep(100); await poll.calls(what === 'hand' ? 2 : 0); }
      return state[app][field] !== was;
    });
  }

  // Music goes to Spotify when it is the thing playing, and to the Mac's media keys otherwise.
  const onSpotify = () => state.spotify.connected && !!state.spotify.track;
  const said = message => message ? { ok: false, message } : true;

  const actions = {
    async screen({ name }) { screen = String(name); await poll.webcam(); return true; },
    async volume({ step }) {
      const by = clamp(step, -20, 20); if (onSpotify() && state.spotify.playing && state.spotify.device && !state.spotify.device.computer) return said(await spotify.commands.volume({ step: by }));
      const v = clamp((state.output.volume ?? 0) + by, 0, 100), unmute = state.output.muted && by > 0;
      state.output.volume = v; if (unmute) state.output.muted = false; hold('output'); push();
      if (unmute) await hw.send('mute', { value: 0 });
      return hw.send('volume', { value: v });
    },
    async mute() { const m = !state.output.muted; state.output.muted = m; hold('output'); push(); return hw.send('mute', { value: m ? 1 : 0 }); },
    async media({ key }) { if (!Object.hasOwn(MEDIA_KEY, key)) throw new BadRequest('unknown media key'); if (onSpotify()) return said(await spotify.commands[key]()); return hw.send('media', { value: MEDIA_KEY[key] }); },
    async light({ on, step, temperature }) {
      const l = state.litra; if (!l.connected) return false;
      let send;
      if (on !== undefined) { l.on = !!on; send = ['litra.power', on ? 1 : 0]; }
      else if (step !== undefined) { l.brightness = clamp(l.brightness + clamp(step, -60, 60), 20, 250); send = ['litra.brightness', l.brightness]; }
      else { l.temperature = Math.round(clamp(temperature, 2700, 6500) / 100) * 100; send = ['litra.temperature', l.temperature]; }
      hold('litra'); push(); return hw.send(send[0], { value: send[1] });
    },
    async camera({ name, value, step }) {
      if (!WEBCAM.includes(name)) throw new BadRequest('unknown webcam control');
      const c = state.camera[name]; if (!c || c.error) return false;
      c.value = clamp(step === undefined ? value : c.value + clamp(step, -400, 400), c.min ?? 0, c.max ?? 1);
      hold('camera'); push(); return hw.send('camera.set', { name, value: c.value });
    },
    async call({ what }) { if (!Object.hasOwn(CALL_FIELD, what)) throw new BadRequest('unknown call button'); return inOrder(() => pressCall(what)); },
    // Switch microphone (whole Mac) or camera (inside the Zoom call).
    async use({ kind, id }) {
      if (kind !== 'mic' && kind !== 'camera') throw new BadRequest('unknown device kind');
      const list = kind === 'mic' ? 'mics' : 'cameras';
      if (!state.devices[list].some(d => d.id === id)) throw new BadRequest('unknown device');
      if (kind === 'camera' && !state.zoom.inCall) return false;
      return inOrder(() => pending('use' + kind, async () => { const ok = await calls.send(kind + '.use', { device: id }); await poll.devices(); return ok; }));
    },
    async session({ id }) {
      const s = urls.get(id); if (!s) throw new BadRequest('unknown session');
      await openUrl(s.url); for (const x of [id, ...s.earlier]) sessions.markSeen(x); await poll.sessions(); return true;
    },
    async spotify({ what, id, clientId }) {
      if (!spotify) return false;
      if (what === 'connect') { await connectSpotify(clientId); return true; }
      if (!['like', 'playlist', 'device', 'lists'].includes(what)) throw new BadRequest('unknown Spotify action');
      if (what === 'playlist' && !state.spotify.playlists.some(p => p.id === id) || what === 'device' && !state.spotify.devices.some(d => d.id === id)) throw new BadRequest('unknown Spotify item');
      return said(await spotify.commands[what]({ id }));
    },
    async open({ app }) { if (!Object.hasOwn(APPS, app)) throw new BadRequest('unknown app'); await openApp(APPS[app]); return true; },
  };

  return {
    state, poll, activeCall, push, screen: () => screen,
    watching: () => listeners.size > 0,
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    setMedia(m) { state.media = m; push(); },
    async run(request) {
      if (!request || !Object.hasOwn(actions, request.do)) throw new BadRequest('unknown action');
      const r = await actions[request.do](request); return r?.message ? r : { ok: !!r };
    },
  };
}
