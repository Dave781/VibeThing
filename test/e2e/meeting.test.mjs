// Meeting alerts: a card when one is coming up, and a large, flashing one when it starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
const x = useController();
const SOON = { id: 'm1', title: 'Design review', when: '10:45 AM, in 9 min', starting: false }, NOW = { ...SOON, when: '10:45 AM, starting now', starting: true };
const shown = () => x.b.run("document.querySelector('section.on').id"), card = () => x.b.run("document.getElementById('meeting').className"), cleared = () => x.sent.filter(q => q.do === 'meeting').map(q => q.id);
const until = async (f, want, ms = 2000) => { let got; for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 20))) { got = await f(); if (got === want) return; } assert.equal(got, want); };
const box = q => x.b.run(`(() => { const { left, top, right, bottom } = document.querySelector('${q}').getBoundingClientRect(); return { left, top, right, bottom }; })()`);
const session = (n, status, o = {}) => ({ id: 's' + n, app: n % 2 ? 'Claude' : 'Codex', title: 'Task ' + n, status, reason: 'Working', ago: '3 min ago', at: 100 - n, url: 'app://open/' + n, earlier: [], ...o });

test('one that is coming up shows on every screen until you tap it, and never changes the screen', async () => {
  for (const k of ['1', '2', '3', '4', 'm']) {
    await x.b.key(k); const at = await shown(); x.meet(SOON); await until(card, 'on'); assert.equal(await shown(), at); await x.b.sees('#meetingtitle', 'Design review'); await x.b.sees('#meetingwhen', '10:45 AM, in 9 min'); await x.b.sees('#meetinghow', 'Tap to clear');
    x.meet({ ...SOON, when: '10:45 AM, in 8 min' }); await x.b.sees('#meetingwhen', '10:45 AM, in 8 min'); await x.settled(); await x.b.tap('#meeting'); await until(card, ''); assert.equal(await shown(), at);
  }
  assert.deepEqual(cleared(), Array(5).fill('m1'));
});
test('while a card shows, every session can still be scrolled clear of it, by finger and by knob', async () => {
  await x.show(Array.from({ length: 12 }, (_, i) => session(i, 'working'))); x.meet(SOON); await until(card, 'on'); await x.b.sees('#rows button:last-child b', 'Task 11');
  const clear = () => x.b.run("(() => { const r = document.querySelector('#rows button:last-child').getBoundingClientRect(); return r.top >= rows.getBoundingClientRect().top - 1 && r.bottom <= document.getElementById('meeting').getBoundingClientRect().top; })()"); assert.equal(await clear(), false);
  for (let i = 0; i < 6; i++) await x.b.swipe('#rows', -200); await until(clear, true); for (let i = 0; i < 6; i++) await x.b.swipe('#rows', 200); await until(clear, false); for (let i = 0; i < 12; i++) await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 11'); await until(clear, true);
});
test('the session a press would open stays in view when the card takes its place', async () => {
  await x.show([session(0, 'working'), session(1, 'working'), session(2, 'working'), session(3, 'waiting')]); await x.b.sees('#value', '1'); await x.b.tap('[data-sort=recent]'); await x.b.sees('#sorts .on', 'Recent'); await x.b.sees('#rows .on b', 'Task 3'); assert.ok((await box('#rows .on')).bottom > 400); x.meet(SOON); await until(card, 'on');
  assert.ok((await box('#rows .on')).bottom <= (await box('#meeting')).top); await x.b.sees('#rows .on b', 'Task 3');
});
test('the session alert stays hidden while a meeting shows', async () => {
  const alert = () => x.b.run("getComputedStyle(document.getElementById('alert')).display !== 'none'"), asks = o => session(1, 'waiting', { at: Date.now() + 1000, reason: 'Needs permission', ...o });
  await x.show([]); await x.b.key('2'); await x.show([asks()]); await until(alert, true); x.meet(SOON); await until(card, 'on'); assert.equal(await alert(), false); await x.show([asks(), asks({ id: 's9', title: 'Task 9' })]); await x.b.sees('#dot', '2'); assert.equal(await alert(), false);
});

// Every moment of the flash, 20 a second for two seconds, as [words, background] pairs.
const frames = () => x.b.run(`(() => { const e = document.getElementById('meeting'), [a] = e.getAnimations(), all = []; a.pause(); for (let t = 0; t < 2000; t += 50) { a.currentTime = t; const c = getComputedStyle(e); all.push([c.color, c.backgroundColor]); } a.play(); return all; })()`);
const light = c => c.match(/\d+/g).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0);
const contrast = pair => { const [a, b] = pair.map(light).sort((p, q) => q - p); return (a + .05) / (b + .05); };
async function flashes() {
  const all = await frames(), looks = new Set(all.map(String)), changes = all.filter((f, i) => i && String(f) !== String(all[i - 1])).length;
  assert.equal(looks.size, 2, 'two steps and nothing in between'); assert.ok(changes >= 2 && changes <= 8, `${changes} changes in two seconds`); assert.ok(all.every(f => contrast(f) >= 4.5), 'readable at every moment');
}
test('one that is starting covers everything under the top row, and flashes slowly enough to read, in every scheme', async () => {
  x.meet(NOW); await until(card, 'on now big'); await x.b.sees('#meetingwhen', '10:45 AM, starting now'); await x.b.sees('#meetinghow', 'Tap or press the knob to clear');
  assert.deepEqual(await x.b.run("[[30, 80], [270, 270], [510, 460], [590, 270], [710, 90], [745, 390], [785, 460]].map(([x, y]) => document.elementFromPoint(x, y).closest('button').id)"), Array(7).fill('meeting')); assert.ok((await box('#tabs')).bottom <= (await box('#meeting')).top); assert.equal(await x.b.run("getComputedStyle(document.getElementById('dial')).display"), 'none');
  for (const name of ['harbor', 'lamplight', 'night', 'violet']) { await x.controller.run({ do: 'setting', name: 'theme', value: name }); await until(() => x.b.run('document.documentElement.dataset.theme'), name); await flashes(); }
  await x.b.key('3'); assert.equal(await shown(), 'music'); assert.equal(await card(), 'on now big'); await x.settled(); await x.b.tap('#meeting'); await until(card, ''); assert.equal(await shown(), 'music');
});
test('then the knob and the back button only clear it', async () => {
  await x.show([session(1, 'waiting')]); await x.b.sees('#value', '1'); x.meet(NOW); await until(card, 'on now big'); await x.settled(); await x.b.key('Enter'); await until(card, ''); assert.deepEqual(x.urls, [], 'no session was opened');
  await x.b.key('2'); await x.b.tap('[data-pick=mic]'); x.meet(NOW); await until(card, 'on now big'); await x.settled(); await x.b.key('Escape'); await until(card, ''); assert.equal(await shown(), 'picker', 'the list is still open'); assert.deepEqual(cleared(), ['m1', 'm1']); await x.b.key('Escape'); await x.b.key('Escape'); assert.equal(await shown(), 'sessions');
});
test('during a call it stays a small card, clear of the call buttons, and the knob and back button work as usual', async () => {
  await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await x.settled();
  for (const m of [SOON, NOW]) { x.meet(m); await until(card, m.starting ? 'on now' : 'on'); await x.b.sees('#meetinghow', 'Tap to clear'); const { top } = await box('#meeting'); for (const q of ['#tabs', '#mic', '#cam', '#hand', '#leave']) assert.ok((await box(q)).bottom <= top, q); }
  await flashes(); await x.b.key('Enter'); await x.b.sees('#mic', 'Muted'); await x.b.key('Escape'); assert.equal(await shown(), 'sessions'); assert.deepEqual(cleared(), []); await x.settled(); await x.b.tap('#meeting'); await until(card, ''); assert.deepEqual(cleared(), ['m1']);
});
test('a press already on its way when a card comes up, or changes to another meeting, clears nothing', async () => {
  await x.show([session(1, 'waiting')]); await x.b.sees('#value', '1'); x.meet(NOW); await until(card, 'on now big'); await x.b.key('Enter'); await x.b.tap('#meeting'); assert.equal(await card(), 'on now big'); assert.deepEqual([cleared(), x.urls], [[], []]);
  await x.settled(); x.meet({ ...NOW, id: 'm2', title: 'Standup' }); await x.b.sees('#meetingtitle', 'Standup'); await x.b.tap('#meeting'); assert.deepEqual(cleared(), [], 'a second tap, meant for the one before'); await x.settled(); await x.b.tap('#meeting'); await until(card, ''); assert.deepEqual(cleared(), ['m2']);
});
test('a call that blinks out for a moment never puts the large card over the call buttons', async () => {
  await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); x.meet(NOW); await until(card, 'on now'); await x.set({ zoom: { running: true, inCall: false } }); await x.b.sees('#corner', 'Settings'); x.meet({ ...NOW, when: 'Started 1 min ago' }); await x.b.sees('#meetingwhen', 'Started 1 min ago'); assert.equal(await card(), 'on now');
  await x.later(10100); x.meet({ ...NOW, when: 'Started 2 min ago' }); await until(card, 'on now big');
});
test('two minutes without use still returns to Sessions', async () => { await x.b.key('3'); x.meet(SOON); await until(card, 'on'); await x.later(121000); await until(shown, 'sessions', 7000); assert.equal(await card(), 'on'); });

// The whole path: what the Mac sees, the rules, and the page.
const MIN = 6e4, shows = async on => { let got; for (const end = Date.now() + 6000; Date.now() < end; await new Promise(r => setTimeout(r, 20))) { got = /on/.test(await card()); if (got === on) return; } assert.equal(got, on); };
const start = Math.ceil(Date.now() / MIN) * MIN, helper = async (o = {}) => { await x.mac.send('test.set', { values: { meetings: { access: 'ok', found: true, events: [], alerts: [], stacked: false, ...o } } }); await x.controller.poll.meetings(); }, event = m => ({ id: 'e', title: 'Design review', start: start + m * MIN, end: start + (m + 30) * MIN, people: true });
test('a meeting from the helper shows on the page, and a tap clears it for good', async () => {
  await helper({ events: [event(5)] }); await x.b.sees('#meetingtitle', 'Design review'); assert.match(await x.b.text('#meetingwhen'), /^\d+:\d\d [AP]M, in [56] min$/); await x.settled(); await x.b.tap('#meeting'); await shows(false); await x.controller.poll.meetings(); assert.doesNotMatch(await card(), /on/);
});
test('closing the alert on the Mac takes it off the page, and joining a call does too', async () => {
  const alerts = [{ id: 'a', title: 'Design review', text: 'Today at ' + new Date(start + 5 * MIN).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + ' Work', stays: true }]; await helper({ alerts }); await x.b.sees('#meetingtitle', 'Design review'); await shows(true); await helper(); await shows(false);
  await helper({ events: [{ ...event(4), title: 'Standup' }] }); await x.b.sees('#meetingtitle', 'Standup'); await shows(true); await x.set({ zoom: ZOOM }); await shows(false); await x.b.sees('#callname', 'Zoom call');
});
