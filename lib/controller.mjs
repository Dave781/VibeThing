import { SORTS } from './sessions.mjs';
import { createMeetings } from './meetings.mjs';

// The controller's state and every action the page may ask for. No I/O of its own: helpers are passed in.
const HOLD_MS = 900; // after a change, ignore stale readings of the same thing so the dial does not jump back
const MEDIA_MS = 2500; // macOS takes longer to say that music started or stopped
const CONFIRM_MS = 3000;
const CALL_FIELD = { mic: 'muted', cam: 'camera', hand: 'hand', leave: 'inCall' };
const MEDIA_KEY = { play: 16, next: 17, previous: 18 };
const WEBCAM = ['zoom', 'autofocus', 'brightness', 'contrast', 'autowhite'];
const APPS = ['zoom', 'teams'];
// What each screen shows besides sessions, calls, and meetings, and how often to read it, in ms.
const SHOWS = { calls: { hardware: 1500, devices: 3000 }, music: { hardware: 1500, spotify: 4000 }, light: { hardware: 1500 }, camera: { webcam: 4000 } };
export const THEMES = { violet: 'light', aqua: 'light', luminous: 'light', violetdark: 'dark', aquadark: 'dark', luminousdark: 'dark', harbor: 'dark', lamplight: 'dark', night: 'dark' };
const partner = theme => theme.endsWith('dark') ? theme.slice(0, -4) : theme + 'dark'; // the other half of a pair
const ofMode = mode => Object.keys(THEMES).filter(t => THEMES[t] === mode);
// mode: auto follows the Mac. `dark` and `light` are the scheme to use in each.
const CHOICES = { mode: ['auto', 'light', 'dark'], dark: ofMode('dark'), light: ofMode('light'), sort: Object.keys(SORTS) };
export const DEFAULTS = Object.fromEntries(Object.entries(CHOICES).map(([k, v]) => [k, v[0]]));
export class BadRequest extends Error {}

export function clamp(value, low, high) {
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n)) throw new BadRequest('expected a number');
  return Math.max(low, Math.min(high, Math.round(n)));
}

// Runs a program while it is wanted, and starts it again if it ends by itself.
export function keepRunning(start, wait = 3000) {
  let program = null;
  return function want(on) {
    program?.kill(); program = null; if (!on) return;
    const mine = program = start(); mine.on('exit', () => setTimeout(() => { if (program === mine) want(true); }, wait));
  };
}

export function createController({ hw, calls, meetings = null, calendar = null, openApp, openUrl = async () => {}, sessions = null, spotify = null, connectSpotify = async () => {}, nowPlaying = () => {}, link = async () => {}, saved = {}, saveSettings = async () => {}, log = () => {}, now = Date.now, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  const state = { output: {}, litra: {}, camera: {}, devices: { mics: [], cameras: [] }, zoom: {}, teams: {}, trusted: true, media: {}, pending: {}, settings: { ...DEFAULTS }, sessions: [], meeting: null, calendar: 'ok', spotify: spotify ? spotify.state : {} };
  for (const k of Object.keys(DEFAULTS)) if (CHOICES[k].includes(saved[k])) state.settings[k] = saved[k]; // anything else in the file is ignored
  let macDark = true;
  const modeNow = () => state.settings.mode === 'auto' ? (macDark ? 'dark' : 'light') : state.settings.mode;
  const applyTheme = () => { state.theme = state.settings[modeNow()]; };
  applyTheme();
  const listeners = new Set(), heldUntil = {}, agenda = createMeetings(now);
  let lastSent = '', screen = 'sessions', found = [], cleared = null, lastTeams = -Infinity, micOn = true, lastHand = -Infinity, heard = {}, queue = Promise.resolve();

  const hold = (k, ms = HOLD_MS) => { heldUntil[k] = now() + ms; }, held = k => now() < (heldUntil[k] ?? 0);
  function push() { const s = JSON.stringify(state); if (s !== lastSent) { lastSent = s; for (const f of listeners) f(s); } }
  const activeCall = () => state.zoom.inCall ? 'zoom' : state.teams.inCall ? 'teams' : null;

  const sortSessions = () => { state.sessions = [...found].sort(SORTS[state.settings.sort]).map(({ url, at, looked, task, earlier, ...s }) => ({ ...s, earlier: earlier.length, fresh: isFresh({ ...s, at, looked }) })); };
  // Fresh means it still deserves the dot: you have not cleared it here, or looked at it on the Mac, since it began waiting or finished.
  function isFresh({ id, status, at, looked = 0 }) { const c = cleared?.get(id); return (status === 'waiting' || status === 'finished') && looked < at && !(c && c.status === status && at <= c.time); }
  const clear = list => { for (const { id, status, earlier } of list) for (const run of [id, ...earlier]) cleared.set(run, { status, time: now() }); };
  const reviewed = s => ({ ...s, looked: now(), ...(s.status === 'waiting' ? { reviewed: true } : (s.status === 'finished' || s.reason === 'Finished') && { status: 'idle', reason: 'Reviewed' }) });
  // macOS reports a change in music only once, so what it said during a hold is used when the hold ends.
  const showMedia = () => { state.media = held('media') ? { ...heard, playing: state.media.playing } : heard; };
  const showMeeting = () => { state.meeting = agenda.current(); push(); };

  const poll = {
    // Asking the light takes a while, and the knob would wait for it, so that is done only on its own screen.
    async hardware() { const s = await hw.send('status', screen === 'light' ? { light: true } : {}); showMedia(); if (!s) return push(); for (const k of ['output', 'litra']) if (s[k] && !held(k)) state[k] = s[k]; sessions?.setFront(s.front); if (s.dark !== undefined) { macDark = !!s.dark; applyTheme(); } push(); },
    async sessions() {
      found = await sessions.read();
      if (!cleared) { cleared = new Map(); clear(found.filter(s => s.status === 'finished')); } // what finished before starting up is not news
      for (const id of cleared.keys()) if (!found.some(s => s.id === id || s.earlier.includes(id))) cleared.delete(id);
      sortSessions(); push();
    },
    async devices() { const d = await hw.send('devices'); if (d && !held('devices')) { state.devices = d; push(); } },
    async webcam() { if (held('camera')) return; const c = await hw.send('camera'); if (c && !held('camera')) { state.camera = c; push(); } },
    // value bits: 1 = search the Teams window (slow), 2 = check Zoom's raised hand. Zoom's mute and camera are always read.
    // A Teams call uses the microphone, so while nothing uses it the search can wait. An older helper does not say, and then it cannot.
    async calls(force = 0) {
      const t = now(); let value = force;
      if (state.teams.inCall || (!state.zoom.inCall && t - lastTeams >= (micOn ? 3000 : 30e3))) value |= 1;
      if (state.zoom.inCall && t - lastHand > 2000) value |= 2;
      if (value & 1) lastTeams = t; if (value & 2) lastHand = t;
      const r = await calls.send('calls', { value }); if (!r) return;
      const { mic = true, ...s } = r; micOn = mic; Object.assign(state, s); if (agenda.call(activeCall())) showMeeting(); else push();
    },
    async meetings() {
      const r = await meetings.send('meetings', calendar ? { calendar } : {});
      if (r) { state.calendar = r.access !== 'ok' ? 'denied' : calendar && !r.found ? 'missing' : 'ok'; agenda.read(r); }
      showMeeting(); // time has moved on, even without an answer
    },
    async spotify() { await spotify?.poll().catch(() => {}); }, // failures show on the screen
    async link() { await link(); },
  };

  // ---------- reading each thing again and again, only as often as what is on the screen needs
  const timers = {}, busy = new Set(), again = new Set(); let started = false, player = false, pageAt = now(); // pageAt: when a page was last connected
  function pace(name) { // ms until the next read, or 0 for none
    if (name === 'link') return listeners.size ? 60e3 : now() - pageAt < 60e3 ? 4000 : 15e3; // without a page there is a Car Thing to find. After a minute it is probably not plugged in
    if (!listeners.size) return 0;
    return SHOWS[screen]?.[name] ?? { calls: activeCall() ? 500 : 1500, meetings: state.meeting ? 1500 : 5000, sessions: 5000, hardware: 5000 }[name] ?? 0;
  }
  async function read(name) {
    if (busy.has(name)) return void again.add(name); // it began before this was asked, so what it brings may be old
    clearTimeout(timers[name]); if (started && !pace(name)) return;
    busy.add(name); try { await poll[name](); } catch (e) { log(e.message); } busy.delete(name); if (again.delete(name)) return read(name);
    const ms = started && pace(name); if (ms) timers[name] = setTimeout(read, ms, name);
  }
  function runPlayer() { const on = started && listeners.size > 0 && screen === 'music'; if (on !== player) nowPlaying(player = on); } // a program of its own, so it runs only while Music is open
  function readPage() { for (const name of Object.keys(poll)) if (name !== 'link') read(name); runPlayer(); }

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

  const said = message => message ? { ok: false, message } : true;

  const actions = {
    async screen({ name }) { screen = String(name); runPlayer(); await Promise.all(Object.keys(SHOWS[screen] ?? {}).map(read)); return true; }, // so nothing on it is old
    // Volume and media keys are this computer's, unless the page asks for Spotify.
    async volume({ step, on }) {
      const by = clamp(step, -20, 20); if (on === 'spotify' && spotify) return said(await spotify.commands.volume({ step: by }));
      const v = clamp((state.output.volume ?? 0) + by, 0, 100), unmute = state.output.muted && by > 0;
      state.output.volume = v; if (unmute) state.output.muted = false; hold('output'); push();
      if (unmute) await hw.send('mute', { value: 0 });
      return hw.send('volume', { value: v });
    },
    async mute() { const m = !state.output.muted; state.output.muted = m; hold('output'); push(); return hw.send('mute', { value: m ? 1 : 0 }); },
    async media({ key, on }) {
      if (!Object.hasOwn(MEDIA_KEY, key)) throw new BadRequest('unknown media key'); if (on === 'spotify' && spotify) return said(await spotify.commands[key]());
      if (key === 'play') { state.media = { ...state.media, playing: !state.media.playing }; hold('media', MEDIA_MS); push(); }
      return hw.send('media', { value: MEDIA_KEY[key] });
    },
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
    async meeting({ id }) { if (state.meeting?.id === id) { agenda.clear(state.meeting); showMeeting(); } return true; }, // takes a meeting alert off the screen
    async clear() { if (cleared) clear(found); sortSessions(); push(); return true; }, // takes the dot away, and leaves the sessions in the list
    async setting({ name, value }) {
      const allowed = { theme: Object.keys(THEMES), mode: CHOICES.mode, sort: CHOICES.sort };
      if (!Object.hasOwn(allowed, name) || !allowed[name].includes(value)) throw new BadRequest('unknown setting');
      const s = state.settings = { ...state.settings };
      if (name !== 'theme') s[name] = value;
      else { const m = THEMES[value]; if (m !== modeNow()) s.mode = m; s[m] = value; const other = partner(value); if (Object.hasOwn(THEMES, other)) s[THEMES[other]] = other; } // picking always shows that scheme now, so one from the other mode switches to it. Its partner is set for the other mode, so Auto keeps the pair
      if (name === 'sort') sortSessions(); applyTheme(); push(); await saveSettings(state.settings); return true;
    },
    async session({ id }) {
      const s = found.find(x => x.id === id); if (!s) throw new BadRequest('unknown session');
      found = found.map(x => x === s ? reviewed(s) : x); sortSessions(); push(); // at once. Reading them all again takes longer, and puts it back if it did not open
      try { await openUrl(s.url); for (const x of [id, ...s.earlier]) sessions.markSeen(x); } finally { poll.sessions().catch(() => {}); }
      return true;
    },
    async spotify({ what, id, clientId }) {
      if (!spotify) return false;
      if (what === 'connect') { await connectSpotify(clientId); return true; }
      if (!['like', 'playlist', 'device', 'lists'].includes(what)) throw new BadRequest('unknown Spotify action');
      if (what === 'playlist' && !state.spotify.playlists.some(p => p.id === id) || what === 'device' && !state.spotify.devices.some(d => d.id === id)) throw new BadRequest('unknown Spotify item');
      return said(await spotify.commands[what]({ id }));
    },
    async open({ app }) { if (!APPS.includes(app)) throw new BadRequest('unknown app'); await openApp(app); return true; },
  };

  return {
    state, poll, push,
    start() { started = true; read('link'); readPage(); },
    stop() { started = false; again.clear(); for (const t of Object.values(timers)) clearTimeout(t); runPlayer(); },
    subscribe(f) { listeners.add(f); if (started) readPage(); return () => { listeners.delete(f); pageAt = now(); if (started) read('link'); runPlayer(); }; },
    setMedia(m) { heard = m; showMedia(); push(); },
    async run(request) {
      if (!request || !Object.hasOwn(actions, request.do)) throw new BadRequest('unknown action');
      const r = await actions[request.do](request); return r?.message ? r : { ok: !!r };
    },
  };
}
