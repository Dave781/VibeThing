import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createController, keepRunning, clamp, BadRequest } from '../../lib/controller.mjs';
import { claudeSessions, codexSessions, group } from '../../lib/sessions.mjs';

// A controller with scripted helpers and a clock that only moves when told to.
function setup({ zoom = {}, teams = {}, confirms = true } = {}) {
  let time = 100000; const sent = [], apps = { zoom, teams }, opened = [];
  const FIELD = { mic: 'muted', cam: 'camera', hand: 'hand', leave: 'inCall' };
  const replies = {
    status: ({ light }) => ({ output: { volume: 50, muted: false }, ...(light && { litra: { connected: true, on: false, brightness: 100, temperature: 4000 } }) }),
    devices: () => ({ mics: [{ id: 'm1', name: 'A', current: true }, { id: 'm2', name: 'B' }], cameras: [{ id: 'c1', name: 'C', current: true }] }),
    camera: () => ({ connected: true, zoom: { value: 100, min: 100, max: 500 }, contrast: { error: '0x1' } }),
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
  const { c, last } = setup(); await c.run({ do: 'screen', name: 'light' });
  for (let i = 0; i < 4; i++) await c.run({ do: 'light', step: 60 }); assert.equal(last('litra.brightness').value, 250);
  await c.run({ do: 'light', temperature: 4449 }); assert.equal(last('litra.temperature').value, 4400);
  await c.run({ do: 'light', temperature: 9000 }); assert.equal(last('litra.temperature').value, 6500);
  c.state.litra = { connected: false }; assert.deepEqual(await c.run({ do: 'light', on: true }), { ok: false });
});

test('the light is asked for only on its own screen, and is remembered elsewhere', async () => {
  const { c, last } = setup(); await c.poll.hardware(); assert.equal(last('status').light, undefined); assert.deepEqual(c.state.litra, {}); await c.run({ do: 'screen', name: 'light' }); assert.equal(last('status').light, true); assert.equal(c.state.litra.brightness, 100, 'known as soon as it opens');
  await c.run({ do: 'screen', name: 'music' }); assert.equal(last('status').light, undefined); assert.equal(c.state.litra.brightness, 100);
});

test('webcam controls respect the camera limits and report ones it lacks', async () => {
  const { c, last } = setup(); await c.run({ do: 'screen', name: 'camera' });
  await c.run({ do: 'camera', name: 'zoom', step: 30 }); assert.equal(last('camera.set').value, 130);
  await c.run({ do: 'camera', name: 'zoom', value: 9999 }); assert.equal(last('camera.set').value, 500);
  assert.deepEqual(await c.run({ do: 'camera', name: 'contrast', value: 1 }), { ok: false });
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

test('the slow Teams search is skipped during a Zoom call, and otherwise runs often only while a microphone is in use', async () => {
  const z = setup({ zoom: { inCall: true } }); await z.c.poll.calls(); z.advance(60000); await z.c.poll.calls(); assert.equal(z.last('calls').value & 1, 0);
  for (const [mic, wait] of [[true, 3000], [undefined, 3000], [false, 30000]]) {
    const { c, last, advance, replies } = setup(), calls = replies.calls, look = async ms => { advance(ms); await c.poll.calls(); return last('calls').value & 1; }; replies.calls = () => ({ ...calls(), mic });
    assert.equal(await look(0), 1); assert.equal(await look(wait - 1), 0, `mic ${mic}`); assert.equal(await look(1), 1, `mic ${mic}`); assert.equal(c.state.mic, undefined, 'the page has no use for it');
  }
  const { c, last, advance, replies } = setup(), calls = replies.calls; let mic = false; replies.calls = () => ({ ...calls(), mic }); await c.poll.calls(); advance(5000); mic = true; await c.poll.calls(); advance(1500); await c.poll.calls(); assert.equal(last('calls').value & 1, 1, 'at the first look after the microphone comes on');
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

test('open uses the fixed app list', async () => { const { c, opened } = setup(); await c.run({ do: 'open', app: 'zoom' }); assert.deepEqual(opened, ['zoom']); });

const DEFAULT = { mode: 'auto', dark: 'violetdark', light: 'violet', sort: 'needs' };
function withSettings(saved) { // `mac` sets what the Mac reports next
  const seen = { dark: true }, kept = [], helper = { send: async cmd => cmd === 'status' ? { output: {}, litra: {}, dark: seen.dark } : null };
  const c = createController({ hw: helper, calls: helper, openApp: async () => {}, saved, saveSettings: async s => kept.push({ ...s }) });
  return { c, kept, mac: async dark => { seen.dark = dark; await c.poll.hardware(); }, set: (name, value) => c.run({ do: 'setting', name, value }) };
}
test('settings are checked, saved, and restored, and a damaged file falls back to the defaults', async () => {
  const { c, kept, set } = withSettings({ mode: 'light', dark: 'violet', sort: 'bogus', extra: 1 }); assert.deepEqual(c.state.settings, { ...DEFAULT, mode: 'light' }); assert.equal(c.state.theme, 'violet');
  for (const [name, value] of [['theme', 'x"><script>'], ['sort', 'constructor'], ['toString', 'night'], ['theme', undefined], ['mode', 'dim'], ['dark', 'night']]) await assert.rejects(set(name, value), BadRequest); assert.equal(kept.length, 0);
  await set('sort', 'app'); assert.deepEqual(kept, [{ ...DEFAULT, mode: 'light', sort: 'app' }]); assert.deepEqual(withSettings({}).c.state.settings, DEFAULT);
});
test('auto follows the Mac, and remembers a scheme for each mode', async () => {
  const { c, mac, set } = withSettings({}); assert.equal(c.state.theme, 'violetdark'); await mac(false); assert.equal(c.state.theme, 'violet'); await mac(true); await set('theme', 'night'); assert.equal(c.state.settings.mode, 'auto'); await mac(false); assert.equal(c.state.theme, 'violet'); await mac(true); assert.equal(c.state.theme, 'night');
});
test('light and dark stay put whatever the Mac does', async () => {
  const { c, mac, set } = withSettings({ dark: 'lamplight' }); await mac(true); await set('mode', 'light'); assert.equal(c.state.theme, 'violet'); await mac(false); await mac(true); assert.equal(c.state.theme, 'violet');
  await set('mode', 'dark'); assert.equal(c.state.theme, 'lamplight'); await mac(false); assert.equal(c.state.theme, 'lamplight'); await set('mode', 'auto'); assert.equal(c.state.theme, 'violet');
});
test('picking a scheme from the other mode shows it and switches to that mode', async () => {
  const { c, mac, set } = withSettings({}); await mac(true); await set('theme', 'violet'); assert.equal(c.state.settings.mode, 'light'); assert.equal(c.state.theme, 'violet'); await set('theme', 'night'); assert.equal(c.state.settings.mode, 'dark'); assert.equal(c.state.theme, 'night');
});
test('picking one half of a pair sets the other, so auto keeps them together, and one without a partner changes only its own mode', async () => {
  const { c, mac, set } = withSettings({}); await mac(true); await set('theme', 'aquadark'); assert.equal(c.state.settings.light, 'aqua'); await mac(false); assert.equal(c.state.theme, 'aqua'); await set('theme', 'luminous'); await set('mode', 'auto'); await mac(true); assert.equal(c.state.theme, 'luminousdark'); await set('theme', 'night'); assert.deepEqual([c.state.settings.dark, c.state.settings.light], ['night', 'luminous']);
});
test('changing the sort reorders the list at once', async () => {
  const helper = { send: async () => null }, list = [{ id: 'a', app: 'Codex', title: 'B', status: 'finished', at: 2, earlier: [] }, { id: 'b', app: 'Claude', title: 'A', status: 'waiting', at: 1, earlier: ['z'], url: 'u' }];
  const c = createController({ hw: helper, calls: helper, openApp: async () => {}, sessions: { read: async () => list, setFront() {}, markSeen() {} } }); await c.poll.sessions(); assert.deepEqual(c.state.sessions.map(s => s.id), ['b', 'a'], 'what needs you comes first'); assert.equal(c.state.sessions[0].url, undefined, 'links stay on the Mac'); assert.equal(c.state.sessions[0].earlier, 1);
  list[1].task = 'daily'; await c.poll.sessions(); assert.equal(c.state.sessions[0].task, undefined, 'so does the name of its task');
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
test('a cleared row with several runs stays cleared when you look at the newest one', async () => {
  const { show, fresh, c } = withSessions([]); await c.poll.sessions(); await show([ses('c', 'finished', 1800, { earlier: ['b', 'a'] })], 2000); assert.equal(fresh(), 'c'); await c.run({ do: 'clear' }); assert.equal(fresh(), '');
  await show([ses('b', 'finished', 1700, { earlier: ['a'] })], 2100); assert.equal(fresh(), ''); await show([ses('b', 'finished', 2200, { earlier: ['a'] })], 2300); assert.equal(fresh(), 'b', 'a new run is news');
});
test('looking at a session on the Mac clears its dot, even before you answer', async () => {
  const { c, show, fresh } = withSessions([ses('a', 'waiting', 900, { looked: 100 })]); await c.poll.sessions(); assert.equal(fresh(), 'a'); await show([ses('a', 'waiting', 900, { looked: 950 })]); assert.equal(fresh(), ''); assert.equal(c.state.sessions.length, 1); assert.equal(c.state.sessions[0].looked, undefined);
});
test('sessions with nothing pending never light the dot, and clearing changes only the dot', async () => {
  const list = [ses('i', 'idle', 900), ses('w', 'working', 900), ses('a', 'waiting', 800), ses('f', 'finished', 3000)], { c, show, fresh } = withSessions([]); await c.poll.sessions(); await show(list, 3100); assert.equal(fresh(), 'a,f');
  const before = c.state.sessions.map(({ fresh, ...s }) => s); await c.run({ do: 'clear' }); assert.equal(fresh(), ''); assert.deepEqual(c.state.sessions.map(({ fresh, ...s }) => s), before);
});
test('the page gets the agreed fields of a session, and nothing else', async () => {
  const id = '00000000-0000-4000-8000-000000000001', at = 1.8e12, record = { sessionId: 'local_' + id, cliSessionId: id, title: 'One', lastActivityAt: at, lastTurnEdgeAt: at, scheduledTaskId: 'daily', prs: [{ state: 'OPEN', branch: 'a' }] }, found = [...claudeSessions({ records: [record], live: [{ sessionId: id.replace('1', '2'), status: 'waiting' }], now: at }), ...codexSessions({ threads: [{ id, title: 'Two', at }], unread: new Set([id]), tail: () => ({ running: false }), now: at })];
  const { c } = withSessions(group(found).map(s => ({ ...s, ago: 'just now' }))); await c.poll.sessions(); assert.equal(c.state.sessions.length, 3); for (const s of c.state.sessions) assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(s))).sort(), ['ago', 'app', 'earlier', 'fresh', ...(s.title === 'One' ? ['icon'] : []), 'id', 'reason', 'reviewed', 'status', 'title'], s.title);
});
// Opening one, with a list that takes until `finish` to read again.
function withSlowRead(list, openUrl = async () => {}) {
  const seen = [], log = [], helper = { send: async () => null }; let finish, slow = false;
  const c = createController({ hw: helper, calls: helper, openApp: async () => {}, openUrl: async u => { log.push(u); await openUrl(u); }, now: () => 5000, sessions: { read: () => slow ? new Promise(r => { finish = l => { list = l ?? list; r(list); }; }) : Promise.resolve(list), setFront() {}, markSeen: id => seen.push(id) } });
  return { c, seen, log, start: async () => { await c.poll.sessions(); slow = true; }, finish: async l => { finish(l); await new Promise(setImmediate); }, line: () => c.state.sessions.map(s => `${s.id} ${s.status}${s.reviewed ? ' seen' : ''}${s.fresh ? ' fresh' : ''}${s.reason ? ': ' + s.reason : ''}`) };
}
test('opening a session answers at once, and it moves down the list without waiting for a new read', async () => {
  const { c, seen, log, start, finish, line } = withSlowRead([ses('q', 'waiting', 900, { reason: 'Asked a question' }), ses('p', 'waiting', 800, { reason: 'Needs permission' }), ses('f', 'finished', 700, { reason: 'Finished', earlier: ['e'] }), ses('o', 'idle', 600, { reason: 'Finished' }), ses('n', 'idle', 500, { reason: 'Open' })]); await start();
  assert.deepEqual(await c.run({ do: 'session', id: 'q' }), { ok: true }); assert.deepEqual(line(), ['p waiting fresh: Needs permission', 'f finished: Finished', 'q waiting seen: Asked a question', 'o idle: Finished', 'n idle: Open']);
  await c.run({ do: 'session', id: 'f' }); assert.deepEqual(line().slice(1, 3), ['q waiting seen: Asked a question', 'f idle: Reviewed']); await c.run({ do: 'session', id: 'o' }); await c.run({ do: 'session', id: 'n' }); assert.deepEqual(line().slice(3), ['o idle: Reviewed', 'n idle: Open']);
  assert.deepEqual(seen, ['q', 'f', 'e', 'o', 'n'], 'its earlier repeats count as seen too'); assert.equal(log.length, 4); await finish([ses('z', 'waiting', 950)]); assert.deepEqual(line(), ['z waiting fresh'], 'and then the real list');
});
test('a session that could not be opened goes back to how it was', async () => {
  const { c, seen, start, finish, line } = withSlowRead([ses('f', 'waiting', 700)], async () => { throw new Error('no such app'); }); await start(); await assert.rejects(c.run({ do: 'session', id: 'f' }), /no such app/); assert.deepEqual(seen, []); await finish(); assert.deepEqual(line(), ['f waiting fresh']);
});

test('play and pause show at once, and older news from macOS does not undo them', async () => {
  const { c, last, advance } = setup(), playing = () => c.state.media.playing; c.setMedia({ playing: true, title: 'One' });
  await c.run({ do: 'media', key: 'play' }); assert.equal(last('media').value, 16); assert.equal(playing(), false); advance(1500); c.setMedia({ playing: true, title: 'Two' }); await c.poll.hardware(); assert.equal(playing(), false, 'macOS is late'); assert.equal(c.state.media.title, 'Two', 'the rest is news');
  await c.run({ do: 'media', key: 'play' }); assert.equal(playing(), true, 'a second press starts it again'); c.setMedia({ playing: false, title: 'Two' }); assert.equal(playing(), true); c.setMedia({ playing: true, title: 'Two' }); advance(3000); await c.poll.hardware(); assert.equal(playing(), true);
  c.setMedia({ playing: false, title: 'Two' }); assert.equal(playing(), false, 'paused on the Mac');
});
test('a press that did nothing goes back to what macOS says, and next and previous leave the button alone', async () => {
  const { c, advance } = setup(); c.setMedia({ playing: false, title: 'One' }); await c.run({ do: 'media', key: 'play' }); advance(2400); await c.poll.hardware(); assert.equal(c.state.media.playing, true); advance(100); await c.poll.hardware(); assert.equal(c.state.media.playing, false);
  for (const key of ['next', 'previous']) { await c.run({ do: 'media', key }); assert.equal(c.state.media.playing, false); }
});

const START = new Date(2026, 11, 28, 10, 45).getTime(), REVIEW = { id: 'e1', title: 'Design review', start: START, end: START + 30 * 6e4, people: true };
function withMeetings(o = {}) { // `answer` is what the helper says next
  const x = { time: START - 9 * 6e4, answer: { access: 'ok', found: true, events: [REVIEW], alerts: [], stacked: false }, calls: { zoom: {}, teams: {}, trusted: true }, sent: [] }, helper = { send: async (cmd, args) => { x.sent.push({ cmd, ...args }); return cmd === 'calls' ? x.calls : x.answer; } };
  x.c = createController({ hw: helper, calls: helper, meetings: helper, openApp: async () => {}, now: () => x.time, ...o }); x.look = async ms => { x.time += ms ?? 0; await x.c.poll.meetings(); return x.c.state.meeting && [x.c.state.meeting.title, x.c.state.meeting.when, x.c.state.meeting.starting].join(); }; return x;
}
test('a meeting shows, counts down even without an answer, and goes when tapped', async () => {
  const x = withMeetings(), pushed = []; assert.equal(await x.look(), 'Design review,10:45 AM, in 9 min,false'); x.answer = null; assert.equal(await x.look(6e4), 'Design review,10:45 AM, in 8 min,false'); x.c.subscribe(s => pushed.push(JSON.parse(s).meeting));
  assert.deepEqual(await x.c.run({ do: 'meeting', id: 'another' }), { ok: true }); assert.notEqual(x.c.state.meeting, null, 'a tap on one that is gone leaves this one'); assert.deepEqual(await x.c.run({ do: 'meeting', id: x.c.state.meeting.id }), { ok: true }); assert.deepEqual(pushed, [null], 'the page hears of it at once'); assert.equal(await x.look(6e4), null);
  assert.equal(await x.look(6 * 6e4), 'Design review,10:45 AM, in 1 min,true'); await x.c.run({ do: 'meeting', id: x.c.state.meeting.id }); assert.equal(await x.look(6e4), null);
});
test('joining a call takes the meeting off the screen, and a call that is only being watched does not', async () => {
  const x = withMeetings(); await x.look(); await x.c.poll.calls(); assert.notEqual(x.c.state.meeting, null); x.time += 1500; x.calls = { ...x.calls, zoom: { inCall: true } }; await x.c.poll.calls(); assert.equal(x.c.state.meeting, null); assert.match(await x.look(9 * 6e4), /true$/, 'joined nine minutes early, so it may be another call, and it still flashes');
  const y = withMeetings(); y.calls = x.calls; await y.look(); await y.c.poll.calls(); await y.c.poll.calls(); assert.notEqual(y.c.state.meeting, null);
});
test('the page learns when calendars cannot be read, or the one in the settings is not there', async () => {
  const state = async (answer, calendar) => { const x = withMeetings({ calendar }); x.answer = { ...x.answer, ...answer }; await x.look(); assert.deepEqual(x.sent, [{ cmd: 'meetings', ...(calendar && { calendar }) }]); return x.c.state.calendar; }, NAME = 'me@example.com';
  assert.equal(await state({}, NAME), 'ok'); assert.equal(await state({}), 'ok'); for (const access of ['ask', 'denied']) assert.equal(await state({ access, found: false, events: undefined }, NAME), 'denied'); assert.equal(await state({ found: false, events: [] }, NAME), 'missing'); assert.equal(await state({ found: false }), 'ok', 'no name was given, so none is missing');
  const x = withMeetings(); x.answer = { access: 'denied', alerts: [{ id: 'a', title: 'Standup', text: '10:45 - 11:00am', stays: true }], stacked: false }; assert.equal(await x.look(), 'Standup,10:45 AM, in 9 min,false', 'alerts on the Mac work without a calendar');
});

// Everything the service reads by itself, on a clock that only moves when told to. `pass` counts what ran in that many seconds.
function running(t, { replies = {}, ...o } = {}) {
  t.mock.timers.reset(); t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START }); let count = {}; const player = [], logs = [], note = k => { count[k] = (count[k] ?? 0) + 1; }, take = () => { const c = count; count = {}; return c; };
  const helper = { send: async cmd => { note(cmd); return replies[cmd]?.() ?? null; } }, settle = () => new Promise(setImmediate);
  const c = createController({ hw: helper, calls: helper, meetings: helper, openApp: async () => {}, sessions: { read: async () => { note('sessions'); return []; }, setFront() {}, markSeen() {} }, spotify: { state: {}, poll: async () => note('spotify') }, nowPlaying: on => player.push(on), link: async () => note('link'), log: m => logs.push(m), ...o });
  const now = async job => { take(); const r = job(); await settle(); return [take(), r]; };
  return { c, player, logs, now, open: async name => (await now(() => c.run({ do: 'screen', name })))[0], pass: async seconds => { take(); for (let i = 0; i < seconds * 10; i++) { t.mock.timers.tick(100); await settle(); } return take(); } };
}
const ALWAYS = { status: 12, sessions: 12, calls: 40, meetings: 12, link: 1 }; // in a minute
test('each screen reads only what it shows, and at once when it opens', async t => {
  const { c, open, pass, now, player } = running(t); c.start(); assert.deepEqual((await now(() => c.subscribe(() => {})))[0], { status: 1, sessions: 1, calls: 1, meetings: 1 }, 'a page that connects is up to date at once');
  for (const [name, atOnce, more] of [['sessions', {}, {}], ['calls', { status: 1, devices: 1 }, { status: 40, devices: 20 }], ['music', { status: 1, spotify: 1 }, { status: 40, spotify: 15 }], ['light', { status: 1 }, { status: 40 }], ['camera', { camera: 1 }, { camera: 15 }], ['settings', {}, {}], ['sessions', {}, {}]]) {
    assert.deepEqual(await open(name), atOnce, 'opening ' + name); await pass(5); assert.deepEqual(await pass(60), { ...ALWAYS, ...more }, name); assert.equal(player.at(-1) ?? false, name === 'music', 'now playing on ' + name);
  }
  assert.deepEqual(player, [true, false], 'started and stopped once');
});
test('without a page only the Car Thing is looked for, less often after a minute, and at once when the page goes', async t => {
  const { c, pass, now, player, open } = running(t); assert.deepEqual((await now(() => c.start()))[0], { link: 1 }); assert.deepEqual(await pass(60), { link: 15 }); assert.deepEqual(await pass(60), { link: 4 });
  const [first, leave] = await now(() => c.subscribe(() => {})); assert.equal(first.link, undefined); await pass(60); assert.equal((await pass(60)).link, 1, 'only a check'); await open('music'); assert.deepEqual((await now(leave))[0], { link: 1 }); assert.deepEqual(player, [true, false]); await pass(4); assert.deepEqual(await pass(56), { link: 14 }); assert.deepEqual(await pass(60), { link: 4 });
  await now(() => c.subscribe(() => {})); assert.deepEqual(player, [true, false, true], 'Music was still open');
});
test('calls are read faster during a call, and meetings while one shows', async t => {
  const replies = { calls: () => ({ zoom: { inCall: true }, teams: {}, trusted: true, mic: true }) }, { c, pass, now } = running(t, { replies }); c.start(); await now(() => c.subscribe(() => {})); assert.deepEqual(await pass(60), { ...ALWAYS, calls: 120 });
  replies.meetings = () => ({ access: 'ok', found: true, events: [{ ...REVIEW, start: START + 9 * 6e4 }], alerts: [], stacked: false }); await pass(5); assert.deepEqual(await pass(60), { ...ALWAYS, calls: 120, meetings: 40 });
});
test('a read that began before its screen opened is done again, so nothing on it is old', async t => {
  const asked = [], { c, now, pass } = running(t, { hw: { send: (cmd, args) => new Promise(done => { asked.push({ cmd, light: args.light, done }); }) } }), finish = () => now(() => asked.at(-1).done({ output: {} })), status = () => asked.filter(a => a.cmd === 'status');
  c.start(); await now(() => c.subscribe(() => {})); const [, opened] = await now(() => c.run({ do: 'screen', name: 'light' })); assert.equal(status().length, 1); await finish(); assert.deepEqual(status().map(a => a.light), [undefined, true]); await finish(); await opened; await pass(1); assert.equal(status().length, 2, 'once more, not twice');
});
test('a slow read is never started twice, and a failing one is logged and tried again', async t => {
  let finish; const { c, pass, logs, now } = running(t, { link: () => new Promise(r => { finish = r; }), sessions: { read: async () => { throw new Error('locked'); }, setFront() {} } }); c.start(); let was = finish; await pass(30); assert.equal(finish, was); await now(() => finish()); await pass(4); assert.notEqual(finish, was);
  await now(() => c.subscribe(() => {})); await pass(10); assert.deepEqual(logs, ['locked', 'locked', 'locked']);
});
test('stopping ends everything, so nothing brings the page back while the screen is handed over', async t => {
  const { c, pass, now, open, player } = running(t); c.start(); const [, leave] = await now(() => c.subscribe(() => {})); await open('music'); c.stop(); assert.deepEqual(player, [true, false]); assert.deepEqual((await now(leave))[0], {}); assert.deepEqual(await pass(120), {});
  let looks = 0, finish; const x = running(t, { link: () => { looks++; return new Promise(r => { finish = r; }); } }); x.c.start(); const [, gone] = await x.now(() => x.c.subscribe(() => {})); gone(); x.c.stop(); await x.now(() => finish()); await x.pass(120); assert.equal(looks, 1, 'not even one that was waiting its turn');
});
test('a program runs only while it is wanted, one at a time, and comes back if it ends by itself', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const all = [], up = () => all.filter(p => p.up).length, want = keepRunning(() => { const p = Object.assign(new EventEmitter(), { up: true, kill() { p.up = false; p.emit('exit'); } }); all.push(p); return p; }), pass = ms => t.mock.timers.tick(ms);
  want(true); assert.equal(up(), 1); want(false); assert.equal(up(), 0); pass(9000); assert.equal(all.length, 1, 'stopping it is not a crash'); want(true); all[1].kill(); pass(2999); assert.equal(up(), 0); pass(1); assert.equal(up(), 1); assert.equal(all.length, 3);
  all[2].kill(); want(false); pass(9000); assert.equal(all.length, 3, 'no longer wanted'); want(true); all[3].kill(); want(true); pass(9000); assert.equal(up(), 1); assert.equal(all.length, 5, 'never two');
});
