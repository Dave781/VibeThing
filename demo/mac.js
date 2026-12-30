// The made-up Mac. The controller asks it for the same things it asks the real helper for, and this draws what the Car Thing did.
const $ = id => document.getElementById(id), MIN = 6e4, wait = ms => new Promise(r => setTimeout(r, ms));
const mac = {
  volume: 40, muted: false, song: 0, playing: true, lamp: { connected: true, on: false, brightness: 180, temperature: 3200 },
  webcam: { connected: true, zoom: { value: 100, min: 100, max: 500 }, autofocus: { value: 1 }, autowhite: { value: 1 }, brightness: { value: 128, min: 0, max: 255 }, contrast: { value: 128, min: 0, max: 255 } },
  devices: { mics: [{ id: 'm1', name: 'Desk mic', current: true }, { id: 'm2', name: 'Laptop mic', current: false }], cameras: [{ id: 'c1', name: 'Desk camera', current: true }, { id: 'c2', name: 'Laptop camera', current: false }] },
  zoom: { running: true, inCall: false }, meetings: [], window: null,
};
const SONGS = [['Morning focus mix', 'Example Band'], ['Slow train home', 'The Placeholders'], ['Paper boats', 'Sample & Sons']], COLORS = [['#0955f5', '#ffc885'], ['#7a3ff2', '#85ced1'], ['#0c757b', '#f4c3da']];
const cover = i => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path fill="${COLORS[i][0]}" d="M0 0h8v8H0z"/><circle cx="${3 + i}" cy="5" r="2.6" fill="${COLORS[i][1]}"/></svg>`);

// ---------- sessions
const before = min => Date.now() - min * MIN, session = (n, app, title, status, min, more) => ({ id: `${app}:${n}`, app, title, status, reason: { finished: 'Finished', working: 'Working', idle: 'Reviewed' }[status], reviewed: false, looked: status === 'idle' ? Date.now() : 0, at: before(min), url: `${app}:${n}`, ...more });
const list = [
  session(1, 'Claude', 'Add dark mode to the app', 'finished', 4, { icon: 'pr' }), session(2, 'Claude', 'Speed up the report', 'working', 1, { icon: 'branch' }), session(3, 'Codex', 'Tidy the photo importer', 'working', 2),
  session(4, 'Claude', 'Plan the garden beds', 'idle', 130), session(5, 'ChatGPT', 'Trip ideas for March', 'idle', 65, { icon: 'chat', reason: 'Chat' }), session(6, 'Codex', 'Fix the flaky login test', 'idle', 190),
];
const reader = {
  read: async () => sessions.group(list).map(s => ({ ...s, ago: sessions.ago(Date.now() - s.at) })), setFront() {},
  markSeen(id) { const s = list.find(s => s.id === id); s.looked = Date.now(); if (s.status === 'waiting') s.reviewed = true; else if (s.status === 'finished') Object.assign(s, { status: 'idle', reason: 'Reviewed' }); },
};
function change(s, status, reason) { Object.assign(s, { status, reason, at: Date.now(), looked: 0, reviewed: false }); return controller.poll.sessions(); }
async function work(s, ms) { await change(s, 'working', 'Working'); show(); await wait(ms); if (s.status === 'working') { await change(s, 'finished', 'Finished'); show(); } }
const next = app => list.filter(s => s.app === app && s.status !== 'waiting').sort((a, b) => (b.status === 'working') - (a.status === 'working') || a.at - b.at)[0];

// ---------- what the controller may ask for
const use = (kind, id) => { for (const d of mac.devices[kind]) d.current = d.id === id; return true; };
const media = () => controller.setMedia({ playing: mac.playing, title: SONGS[mac.song][0], artist: SONGS[mac.song][1], app: 'Music', art: mac.song + 1 });
const skip = n => { mac.song = (mac.song + n + SONGS.length) % SONGS.length; mac.playing = true; };
const answers = {
  status: q => ({ output: { connected: true, name: 'Speakers', volume: mac.volume, muted: mac.muted }, dark: false, ...(q.light && { litra: { ...mac.lamp } }) }),
  devices: () => structuredClone(mac.devices), camera: () => structuredClone(mac.webcam), calls: () => ({ zoom: { ...mac.zoom }, teams: { running: false }, trusted: true, mic: mac.zoom.inCall }), meetings: () => ({ access: 'ok', found: true, events: mac.meetings, alerts: [], stacked: false }),
  volume: q => { mac.volume = q.value; return true; }, mute: q => { mac.muted = !!q.value; return true; },
  media: q => { if (q.value === 16) mac.playing = !mac.playing; else skip(q.value === 17 ? 1 : -1); media(); return true; },
  'litra.power': q => { mac.lamp.on = !!q.value; return true; }, 'litra.brightness': q => { mac.lamp.brightness = q.value; return true; }, 'litra.temperature': q => { mac.lamp.temperature = q.value; return true; },
  'camera.set': q => { mac.webcam[q.name].value = q.value; return true; }, 'mic.use': q => use('mics', q.device), 'camera.use': q => use('cameras', q.device),
  call: q => { setTimeout(() => { const z = mac.zoom, f = { mic: 'muted', cam: 'camera', hand: 'hand' }[q.what]; if (f) z[f] = !z[f]; else hangUp(); show(); }, 350); return true; }, // a call app takes a moment
};
const helper = { async send(cmd, q = {}) { const r = answers[cmd](q); show(); return r; } };
const spotify = {
  state: { configured: true, connected: true, problem: null, playing: true, track: { uri: '0', title: 'Paper boats', artist: 'Sample & Sons', art: '2', liked: false }, device: { id: 'd1', name: 'This Mac', computer: true, volume: 40 }, playlists: [{ id: 'p1', name: 'Deep focus' }, { id: 'p2', name: 'Sunday cleaning' }, { id: 'p3', name: 'Road trip' }], devices: [{ id: 'd1', name: 'This Mac', current: true }, { id: 'd2', name: 'Kitchen', current: false }] },
  async poll() {},
  commands: {
    play: () => tune({ playing: !spotify.state.playing }), next: () => track(1), previous: () => track(-1), playlist: () => track(1), lists: () => tune({}), like: () => tune({ track: { ...spotify.state.track, liked: !spotify.state.track.liked } }),
    volume: ({ step }) => tune({ device: { ...spotify.state.device, volume: Math.max(0, Math.min(100, spotify.state.device.volume + step)) } }),
    device: ({ id }) => tune({ devices: spotify.state.devices.map(d => ({ ...d, current: d.id === id })), device: { id, name: id === 'd1' ? 'This Mac' : 'Kitchen', computer: id === 'd1', volume: id === 'd1' ? mac.volume : 30 } }),
  },
};
async function tune(o) { Object.assign(spotify.state, o); controller.push(); show(); }
function track(n) { const i = (Number(spotify.state.track.uri) + n + SONGS.length) % SONGS.length; return tune({ playing: true, track: { uri: String(i), title: SONGS[i][0], artist: SONGS[i][1], art: String(i), liked: false } }); }

const controller = createController({ hw: helper, calls: helper, meetings: helper, sessions: reader, spotify, openUrl: async id => { mac.window = id; setTimeout(show); }, saved: { mode: 'light', light: 'luminous', dark: 'luminousdark' } });

// ---------- drawing the Mac
function show() {
  const s = list.find(s => s.id === mac.window), z = mac.zoom, l = mac.lamp, root = document.documentElement.style, set = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  $('chat').hidden = !s || z.inCall; $('zoom').hidden = !z.inCall; set('front', z.inCall ? 'Zoom' : s ? s.app : 'Finder');
  if (s) { set('chatapp', s.app); set('chattitle', s.title); $('allow').hidden = s.status !== 'waiting'; set('chatsays', s.status === 'waiting' ? 'May I run the tests?' : s.status === 'working' ? 'Working' : s.app === 'ChatGPT' ? 'Chat is open' : 'Finished'); }
  set('zoomsays', `Mic ${z.muted ? 'muted' : 'live'}, camera ${z.camera ? 'on' : 'off'}${z.hand ? ', hand up' : ''}`); $('you').className = 'tile' + (z.camera ? '' : ' off'); root.setProperty('--zoom', mac.webcam.zoom.value / 100);
  set('song', (mac.playing ? '' : 'Paused: ') + SONGS[mac.song][0]); root.setProperty('--level', mac.muted ? 0 : mac.volume); $('level').setAttribute('aria-label', mac.muted ? 'Mac sound is off' : `Mac volume ${mac.volume}`); $('empty').hidden = !!s || z.inCall; set('clock', new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
  $('lamp').className = l.on ? 'on' : ''; root.setProperty('--light', l.temperature < 4030 ? '255, 205, 140' : l.temperature < 5550 ? '255, 236, 205' : '214, 229, 255'); root.setProperty('--glow', l.on ? .25 + .75 * (l.brightness - 20) / 230 : 0);
  document.querySelector('[data-do=call]').textContent = z.inCall ? 'The Zoom call ends' : 'A Zoom call starts'; document.querySelector('[data-do=ask]').disabled = !next('Claude');
}
setInterval(show, 5000);
$('allow').onclick = () => work(list.find(s => s.id === mac.window), 8000);

// ---------- things to try
function hangUp() { mac.zoom = { running: true, inCall: false }; }
const events = {
  ask() { const s = next('Claude'); if (s) return change(s, 'waiting', 'Needs permission'); },
  finish() { return change(next('Codex'), 'finished', 'Finished'); },
  call() { if (mac.zoom.inCall) hangUp(); else mac.zoom = { running: true, inCall: true, muted: false, camera: true, hand: false }; return controller.poll.calls(); },
  meet() { mac.meetings = [{ title: 'Design review', start: Math.floor(Date.now() / 1000) * 1000, people: true }]; return controller.poll.meetings(); },
};
for (const b of document.querySelectorAll('[data-do]')) b.onclick = async () => { await events[b.dataset.do](); show(); };

// ---------- the Car Thing's own buttons and knob
const screen = $('screen'), inside = () => screen.contentWindow; let turned = 0;
const flash = b => { b.classList.add('down'); setTimeout(() => b.classList.remove('down'), 120); };
function press(key) { flash(key === 'Enter' ? $('knob') : document.querySelector(`[data-key="${key}"]`)); const w = inside(); w.document.body.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); }
function turn(n) { turned += n * 8; $('knob').style.setProperty('--turn', turned + 'deg'); const w = inside(); w.document.body.dispatchEvent(new w.WheelEvent('wheel', { deltaX: n, bubbles: true, cancelable: true })); }
const KEYS = { 1: '1', 2: '2', 3: '3', 4: '4', m: 'm', M: 'm', Enter: 'Enter', Escape: 'Escape' }, ARROWS = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };
function key(e) {
  if (!e.isTrusted || e.metaKey || e.ctrlKey || e.altKey) return; const own = e.target.closest && e.target.closest('button, a');
  if (Object.hasOwn(ARROWS, e.key)) turn(ARROWS[e.key]); else if (Object.hasOwn(KEYS, e.key) && !(e.key === 'Enter' && own && own.ownerDocument === document)) { if (!e.repeat) press(KEYS[e.key]); } else return;
  e.preventDefault(); e.stopImmediatePropagation();
}
let rolled = 0;
function wheel(e) { if (!e.isTrusted || e.ctrlKey) return; e.preventDefault(); e.stopImmediatePropagation(); const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; rolled += e.deltaMode ? d * 30 : d; const n = Math.trunc(rolled / 30); if (n) { rolled -= n * 30; for (let i = 0; i < Math.min(3, Math.abs(n)); i++) turn(Math.sign(n)); } }
addEventListener('keydown', key); $('knob').addEventListener('wheel', wheel, { passive: false });
for (const b of document.querySelectorAll('[data-key]')) b.onclick = () => press(b.dataset.key);
{ // drag around the knob to turn it. Without a turn, it is a press
  const knob = $('knob'); let last = null, moved = 0, left = 0; const angle = e => { const r = knob.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI; };
  knob.onpointerdown = e => { knob.setPointerCapture(e.pointerId); last = angle(e); moved = left = 0; };
  knob.onpointermove = e => { if (last === null) return; const a = angle(e), d = (a - last + 540) % 360 - 180; last = a; moved += Math.abs(d); left += d; for (; Math.abs(left) >= 12; left -= Math.sign(left) * 12) turn(Math.sign(left)); };
  knob.onpointerup = knob.onpointercancel = () => { last = null; }; knob.onclick = () => { if (moved < 6) press('Enter'); moved = 0; };
}

addEventListener('click', e => { const b = e.target.closest('button'); if (b && e.detail) b.blur(); }); // after a click, Enter goes back to pressing the knob. With the keyboard, focus stays put

// ---------- the page on the Car Thing talks to the controller in this one, instead of over USB
window.vibething = {
  art: (path, v) => `url("${cover(path === 'art' ? v - 1 : Number(v))}")`,
  connect(w) {
    w.addEventListener('keydown', key, true); w.addEventListener('wheel', wheel, { capture: true, passive: false });
    w.fetch = async (_, { body }) => ({ json: () => controller.run(JSON.parse(body)) });
    w.EventSource = class { constructor() { this.stop = controller.subscribe(s => this.onmessage({ data: s })); this.beats = setInterval(() => this.beat(), 5000); setTimeout(() => { this.onmessage({ data: JSON.stringify(controller.state) }); this.onopen(); }); } addEventListener(_, f) { this.beat = f; } close() { this.stop(); clearInterval(this.beats); } };
  },
};
new ResizeObserver(() => document.documentElement.style.setProperty('--k', Math.min(1.1, $('stage').clientWidth / 1152))).observe($('stage'));
controller.start(); media(); controller.poll.sessions().then(() => { screen.srcdoc = SCREEN; }); show();
