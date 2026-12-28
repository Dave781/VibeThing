import test from 'node:test';
import assert from 'node:assert/strict';
import { createController, clamp, BadRequest } from '../../lib/controller.mjs';

// A controller with scripted helpers and a clock that only moves when told to.
function setup({ zoom = {}, teams = {}, confirms = true } = {}) {
  let time = 100000; const sent = [], apps = { zoom, teams }, opened = [];
  const FIELD = { mic: 'muted', cam: 'camera', hand: 'hand', leave: 'inCall' };
  const replies = {
    status: () => ({ output: { volume: 50, muted: false }, input: {}, litra: { connected: true, on: false, brightness: 100, temperature: 4000 } }),
    devices: () => ({ mics: [{ id: 'm1', name: 'A', current: true }, { id: 'm2', name: 'B' }], cameras: [{ id: 'c1', name: 'C', current: true }] }),
    camera: () => ({ connected: true, zoom: { value: 100, min: 100, max: 500 }, focus: { error: '0x1' } }),
    calls: () => structuredClone({ ...apps, trusted: true }),
    call: q => { if (confirms) apps[q.app][FIELD[q.what]] = !apps[q.app][FIELD[q.what]]; return true; },
  };
  const helper = { send: async (cmd, args = {}) => { sent.push({ cmd, ...args }); return replies[cmd] ? replies[cmd](args) : true; } };
  const c = createController({ hw: helper, calls: helper, openApp: async b => opened.push(b), now: () => time, sleep: async ms => { time += ms; } });
  return { c, sent, replies, apps, opened, advance: ms => { time += ms; }, last: cmd => sent.filter(x => x.cmd === cmd).at(-1), count: cmd => sent.filter(x => x.cmd === cmd).length };
}

test('clamp rounds, limits, and rejects anything that is not a finite number', () => {
  assert.equal(clamp(5.4, 0, 10), 5); assert.equal(clamp(99, 0, 10), 10); assert.equal(clamp(-1, 0, 10), 0);
  for (const bad of [NaN, Infinity, undefined, null, '5', {}]) assert.throws(() => clamp(bad, 0, 10), BadRequest);
});

test('volume steps from the current level and stops at 0 and 100', async () => {
  const { c, last } = setup(); await c.poll.hardware();
  await c.run({ do: 'volume', step: 4 }); assert.equal(last('volume').value, 54);
  for (let i = 0; i < 5; i++) await c.run({ do: 'volume', step: 20 }); assert.equal(last('volume').value, 100);
  for (let i = 0; i < 6; i++) await c.run({ do: 'volume', step: -20 }); assert.equal(last('volume').value, 0);
});

test('turning the volume up unmutes the speakers, turning it down does not', async () => {
  const { c, last, count } = setup(); await c.poll.hardware(); await c.run({ do: 'mute' }); assert.equal(last('mute').value, 1);
  await c.run({ do: 'volume', step: -2 }); assert.equal(count('mute'), 1); assert.equal(c.state.output.muted, true);
  await c.run({ do: 'volume', step: 2 }); assert.equal(last('mute').value, 0); assert.equal(c.state.output.muted, false);
});

test('a stale reading right after a change is ignored, a later one is used', async () => {
  const { c, advance } = setup(); await c.poll.hardware(); await c.run({ do: 'volume', step: 10 });
  await c.poll.hardware(); assert.equal(c.state.output.volume, 60);
  advance(1000); await c.poll.hardware(); assert.equal(c.state.output.volume, 50);
});

test('light brightness and warmth stay in range, and warmth moves in steps of 100', async () => {
  const { c, last } = setup(); await c.poll.hardware();
  for (let i = 0; i < 4; i++) await c.run({ do: 'light', step: 60 }); assert.equal(last('litra.brightness').value, 250);
  await c.run({ do: 'light', temperature: 4449 }); assert.equal(last('litra.temperature').value, 4400);
  await c.run({ do: 'light', temperature: 9000 }); assert.equal(last('litra.temperature').value, 6500);
  c.state.litra = { connected: false }; assert.deepEqual(await c.run({ do: 'light', on: true }), { ok: false });
});

test('webcam controls respect the camera limits and report ones it lacks', async () => {
  const { c, last } = setup(); await c.run({ do: 'screen', name: 'camera' });
  await c.run({ do: 'camera', name: 'zoom', step: 30 }); assert.equal(last('camera.set').value, 130);
  await c.run({ do: 'camera', name: 'zoom', value: 9999 }); assert.equal(last('camera.set').value, 500);
  assert.deepEqual(await c.run({ do: 'camera', name: 'focus', value: 1 }), { ok: false });
});

test('a call button shows as pending until the app confirms it', async () => {
  const { c } = setup({ zoom: { inCall: true, muted: false } }); await c.poll.calls(); const seen = [];
  c.subscribe(s => { const { pending, zoom } = JSON.parse(s); seen.push(`${pending.mic ? 'pending' : 'done'}:${zoom.muted}`); });
  assert.deepEqual(await c.run({ do: 'call', what: 'mic' }), { ok: true });
  assert.equal(seen[0], 'pending:false'); assert.equal(seen.at(-1), 'done:true');
  assert.ok(!seen.includes('done:false'), 'never shows the old state as settled');
});

test('a call button the app never confirms reports failure and keeps the real state', async () => {
  const { c } = setup({ zoom: { inCall: true, muted: false }, confirms: false }); await c.poll.calls();
  assert.deepEqual(await c.run({ do: 'call', what: 'mic' }), { ok: false }); assert.equal(c.state.zoom.muted, false); assert.deepEqual(c.state.pending, {});
});

test('two quick presses run in order and end where they started', async () => {
  const { c, count } = setup({ zoom: { inCall: true, muted: false } }); await c.poll.calls();
  assert.deepEqual(await Promise.all([c.run({ do: 'call', what: 'mic' }), c.run({ do: 'call', what: 'mic' })]), [{ ok: true }, { ok: true }]);
  assert.equal(count('call'), 2); assert.equal(c.state.zoom.muted, false);
});

test('call buttons go to the app that is in a call, and do nothing without one', async () => {
  const none = setup(); await none.c.poll.calls(); assert.deepEqual(await none.c.run({ do: 'call', what: 'mic' }), { ok: false }); assert.equal(none.count('call'), 0);
  const teams = setup({ zoom: { running: true, inCall: false }, teams: { inCall: true, muted: true } }); await teams.c.poll.calls();
  await teams.c.run({ do: 'call', what: 'mic' }); assert.equal(teams.last('call').app, 'teams');
});

test('the slow Teams search is skipped during a Zoom call and spaced out otherwise', async () => {
  const z = setup({ zoom: { inCall: true } }); await z.c.poll.calls(); z.advance(10000); await z.c.poll.calls(); assert.equal(z.last('calls').value & 1, 0);
  const n = setup(); await n.c.poll.calls(); assert.equal(n.last('calls').value, 1); n.advance(1500); await n.c.poll.calls(); assert.equal(n.last('calls').value, 0);
  n.advance(6000); await n.c.poll.calls(); assert.equal(n.last('calls').value, 1);
});

test('the microphone can change any time, the camera only in a Zoom call', async () => {
  const { c, last, apps, count } = setup(); await c.poll.devices(); await c.poll.calls();
  assert.deepEqual(await c.run({ do: 'use', kind: 'mic', id: 'm2' }), { ok: true }); assert.equal(last('mic.use').device, 'm2');
  assert.deepEqual(await c.run({ do: 'use', kind: 'camera', id: 'c1' }), { ok: false }); assert.equal(count('camera.use'), 0);
  apps.zoom = { inCall: true }; await c.poll.calls(); assert.deepEqual(await c.run({ do: 'use', kind: 'camera', id: 'c1' }), { ok: true });
});

test('unknown actions, names, and devices are refused', async () => {
  const { c, sent } = setup(); await c.poll.devices(); const before = sent.length;
  for (const bad of [null, {}, { do: 'nope' }, { do: 'constructor' }, { do: 'media', key: 'toString' }, { do: 'call', what: 'end' }, { do: 'camera', name: 'pan', value: 1 },
    { do: 'use', kind: 'mic', id: 'other' }, { do: 'use', kind: 'speaker', id: 'm1' }, { do: 'open', app: 'terminal' }, { do: 'volume', step: '5' }]) await assert.rejects(c.run(bad), BadRequest, JSON.stringify(bad));
  assert.equal(sent.length, before, 'nothing reached the helpers');
});

test('open uses the fixed app list', async () => { const { c, opened } = setup(); await c.run({ do: 'open', app: 'zoom' }); assert.deepEqual(opened, ['us.zoom.xos']); });

const DEFAULT = { mode: 'auto', dark: 'harbor', light: 'paper', sort: 'needs' };
function withSettings(saved) { // `mac` sets what the Mac reports next
  const seen = { dark: true }, kept = [], helper = { send: async cmd => cmd === 'status' ? { output: {}, input: {}, litra: {}, dark: seen.dark } : null };
  const c = createController({ hw: helper, calls: helper, openApp: async () => {}, saved, saveSettings: async s => kept.push({ ...s }) });
  return { c, kept, mac: async dark => { seen.dark = dark; await c.poll.hardware(); }, set: (name, value) => c.run({ do: 'setting', name, value }) };
}
test('settings are checked, saved, and restored, and a damaged file falls back to the defaults', async () => {
  const { c, kept, set } = withSettings({ mode: 'light', dark: 'paper', sort: 'bogus', extra: 1 }); assert.deepEqual(c.state.settings, { ...DEFAULT, mode: 'light' }); assert.equal(c.state.theme, 'paper');
  for (const [name, value] of [['theme', 'x"><script>'], ['sort', 'constructor'], ['toString', 'night'], ['theme', undefined], ['mode', 'dim'], ['dark', 'night']]) await assert.rejects(set(name, value), BadRequest); assert.equal(kept.length, 0);
  await set('sort', 'app'); assert.deepEqual(kept, [{ ...DEFAULT, mode: 'light', sort: 'app' }]); assert.deepEqual(withSettings({}).c.state.settings, DEFAULT);
});
test('auto follows the Mac, and remembers a scheme for each mode', async () => {
  const { c, mac, set } = withSettings({}); assert.equal(c.state.theme, 'harbor'); await mac(false); assert.equal(c.state.theme, 'paper'); await mac(true); await set('theme', 'night'); assert.equal(c.state.settings.mode, 'auto'); await mac(false); assert.equal(c.state.theme, 'paper'); await mac(true); assert.equal(c.state.theme, 'night');
});
test('light and dark stay put whatever the Mac does', async () => {
  const { c, mac, set } = withSettings({ dark: 'lamplight' }); await mac(true); await set('mode', 'light'); assert.equal(c.state.theme, 'paper'); await mac(false); await mac(true); assert.equal(c.state.theme, 'paper');
  await set('mode', 'dark'); assert.equal(c.state.theme, 'lamplight'); await mac(false); assert.equal(c.state.theme, 'lamplight'); await set('mode', 'auto'); assert.equal(c.state.theme, 'paper');
});
test('picking a scheme from the other mode shows it and switches to that mode', async () => {
  const { c, mac, set } = withSettings({}); await mac(true); await set('theme', 'paper'); assert.equal(c.state.settings.mode, 'light'); assert.equal(c.state.theme, 'paper'); await set('theme', 'night'); assert.equal(c.state.settings.mode, 'dark'); assert.equal(c.state.theme, 'night');
});
test('changing the sort reorders the list at once', async () => {
  const helper = { send: async () => null }, list = [{ id: 'a', app: 'Codex', title: 'B', status: 'finished', at: 2, earlier: [] }, { id: 'b', app: 'Claude', title: 'A', status: 'waiting', at: 1, earlier: ['z'], url: 'u' }];
  const c = createController({ hw: helper, calls: helper, openApp: async () => {}, sessions: { read: async () => list, setFront() {}, markSeen() {} } }); await c.poll.sessions(); assert.deepEqual(c.state.sessions.map(s => s.id), ['b', 'a'], 'what needs you comes first'); assert.equal(c.state.sessions[0].url, undefined, 'links stay on the Mac'); assert.equal(c.state.sessions[0].earlier, 1);
  await c.run({ do: 'setting', name: 'sort', value: 'recent' }); assert.deepEqual(c.state.sessions.map(s => s.id), ['a', 'b']);
});

function withSessions(first) { let time = 1000, list = first; const helper = { send: async () => null }, c = createController({ hw: helper, calls: helper, openApp: async () => {}, now: () => time, sessions: { read: async () => list, setFront() {}, markSeen() {} } });
  return { c, show: async (l, at) => { if (at) time = at; list = l; await c.poll.sessions(); }, fresh: () => c.state.sessions.filter(s => s.fresh).map(s => s.id).join() }; }
const ses = (id, status, at, o = {}) => ({ id, app: 'Claude', title: id, status, at, earlier: [], url: 'u', ...o });
test('the dot is for what is new: waiting always, finished only if it ended since starting up', async () => {
  const { c, show, fresh } = withSessions([ses('old', 'finished', 500), ses('ask', 'waiting', 400), ses('w', 'working', 900)]); await c.poll.sessions(); assert.equal(fresh(), 'ask');
  await show([ses('old', 'finished', 500), ses('w', 'finished', 1500), ses('ask', 'waiting', 400)], 2000); assert.equal(fresh(), 'ask,w');
});
test('clearing takes the dot away but keeps the session, until something new happens in it', async () => {
  const { c, show, fresh } = withSessions([ses('a', 'waiting', 900)]); await c.poll.sessions(); await c.run({ do: 'clear' }); assert.equal(fresh(), ''); assert.equal(c.state.sessions[0].status, 'waiting'); await show([ses('a', 'waiting', 900)], 5000); assert.equal(fresh(), '', 'stays cleared');
  await show([ses('a', 'finished', 6000)], 6100); assert.equal(fresh(), 'a', 'finishing is news'); await c.run({ do: 'clear' }); await show([ses('a', 'waiting', 7000)], 7100); assert.equal(fresh(), 'a', 'so is asking again');
});
test('looking at a session on the Mac clears its dot, even before you answer', async () => {
  const { c, show, fresh } = withSessions([ses('a', 'waiting', 900, { looked: 100 })]); await c.poll.sessions(); assert.equal(fresh(), 'a'); await show([ses('a', 'waiting', 900, { looked: 950 })]); assert.equal(fresh(), ''); assert.equal(c.state.sessions.length, 1); assert.equal(c.state.sessions[0].looked, undefined);
});
