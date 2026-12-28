// The default screen: Claude and Codex sessions, alerts, and opening one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
const x = useController();
const session = (n, status, o = {}) => ({ id: 's' + n, app: n % 2 ? 'Claude' : 'Codex', title: 'Task ' + n, status, reason: { waiting: 'Needs permission', finished: 'Finished', working: 'Working' }[status], ago: '3 min ago', at: 1, url: 'app://open/' + n, earlier: [], ...o });
const shown = () => x.b.run("[...document.querySelectorAll('section.on')].map(e => e.id).join()");

test('sessions is the first screen, and says when nothing needs you', async () => { assert.equal(await shown(), 'sessions'); await x.b.sees('#clear h1', 'Nothing needs you'); await x.b.sees('#value', '0'); });
test('it counts what needs you, and turns the dial the alert color', async () => {
  await x.show([session(1, 'waiting'), session(2, 'waiting'), session(3, 'finished', { earlier: ['s9', 's8'] }), session(4, 'working')]);
  await x.b.sees('#value', '2'); await x.b.sees('#what', 'need you'); await x.b.sees('#dot', '2'); assert.equal(await x.b.run(" document.getElementById('dial').className"), 'alert');
  await x.b.sees('#rows button:nth-child(1) small', 'Needs permission, 3 min ago'); await x.b.sees('#rows button:nth-child(3) small', 'Finished, 3 min ago, and 2 earlier');
});
test('with only finished sessions it counts those, quietly', async () => { await x.show([session(1, 'finished')]); await x.b.sees('#what', 'finished'); assert.equal(await x.b.run("  document.getElementById('dial').className"), 'idle'); });
test('the knob picks a session and a press opens it', async () => {
  await x.show([session(1, 'waiting'), session(2, 'finished')]); await x.b.sees('#rows .on b', 'Task 1'); await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 2'); await x.b.key('Enter');
  await x.b.sees('#note', 'Opened in Codex on your computer.'); assert.deepEqual(x.urls, ['app://open/2']); assert.equal((await x.log('volume')).length, 0, 'the knob did not change the volume');
});
test('tapping opens a session, and its earlier repeats count as read too', async () => { await x.show([session(1, 'finished', { earlier: ['s7'] })]); await x.b.sees('#value', '1'); await x.b.tap('#rows button'); await x.b.sees('#clear h1', 'Nothing needs you'); assert.deepEqual(x.urls, ['app://open/1']); assert.deepEqual(x.seen, ['s1', 's7']); });
test('on another screen a new one raises an alert that opens it', async () => {
  await x.show([session(1, 'finished')]); await x.b.key('2'); await x.show([session(2, 'waiting'), session(1, 'finished')]); await x.b.sees('#alerttitle', 'Task 2'); await x.b.sees('#alertwhy', 'Needs permission. Tap to open.'); assert.equal(await x.b.run("document.getElementById('alert').className"), 'on codex');
  await x.b.tap('#alert'); await x.b.sees('#note', 'Opened in Codex on your computer.'); assert.deepEqual(x.urls, ['app://open/2']);
});
const dot = () => x.b.run("document.getElementById('dot').className + ' ' + document.getElementById('dot').textContent"), alerting = () => x.b.run("document.getElementById('alert').className"), pause = ms => new Promise(r => setTimeout(r, ms));
const becomes = async (f, want) => { let got; for (let i = 0; i < 100; i++) { got = await f(); if (got === want) return; await pause(20); } assert.equal(got, want); };
const soon = () => Date.now() + 1000; // after the screen started, so it is news
test('the dot flashes when you are needed, on every screen, and is solid in another color when something finished', async () => {
  await x.show([]); await x.show([session(1, 'finished', { at: soon() })]); await becomes(dot, 'done 1'); const look = () => x.b.run("(() => { const c = getComputedStyle(document.getElementById('dot')); return [c.backgroundColor, c.animationName].join(' ') })()"), done = await look(); assert.match(done, /none$/);
  await x.show([session(1, 'finished', { at: soon() }), session(2, 'waiting'), session(3, 'waiting')]); await becomes(dot, 'urgent 2'); const urgent = await look(); assert.match(urgent, /flash$/); assert.notEqual(urgent.split(' f')[0], done.split(' n')[0]);
  for (const k of ['2', '3', '4', 'm']) { await x.b.key(k); assert.equal(await dot(), 'urgent 2', 'screen ' + k); }
});
test('it flashes less than three times a second, the safe limit for flashing', async () => { await x.show([session(2, 'waiting')]); await becomes(dot, 'urgent 1'); assert.ok(await x.b.run("parseFloat(getComputedStyle(document.getElementById('dot')).animationDuration)") > 1 / 3); });
test('tapping the corner or pressing button 1 clears the dot and shows the list', async () => {
  await x.show([session(2, 'waiting')]); await x.b.key('2'); await becomes(dot, 'urgent 1'); await x.b.tap('[data-tab=sessions]'); await becomes(dot, ' '); assert.equal(await shown(), 'sessions'); await x.b.sees('#rows b', 'Task 2'); await x.b.sees('#what', 'needs you');
  await x.show([session(2, 'waiting'), session(3, 'waiting')]); await becomes(dot, 'urgent 1'); await x.b.key('1'); await becomes(dot, ' '); assert.deepEqual(x.urls, [], 'clearing opens nothing');
});
test('looking at the session on the Mac clears the dot by itself', async () => { await x.show([session(2, 'waiting', { at: 50, looked: 10 })]); await becomes(dot, 'urgent 1'); await x.show([session(2, 'waiting', { at: 50, looked: 60 })]); await becomes(dot, ' '); await x.show([]); await x.b.sees('#clear h1', 'Nothing needs you'); });
test('going back to the list, or being on it, does not clear the dot by itself', async () => { await x.b.key('2'); await x.show([session(2, 'waiting')]); await becomes(dot, 'urgent 1'); await x.b.key('Escape'); assert.equal(await shown(), 'sessions'); await pause(150); assert.equal(await dot(), 'urgent 1'); });
test('only an urgent session raises the alert, and never for one already there', async () => {
  await x.show([session(1, 'waiting')]); await x.b.sees('#value', '1'); await x.b.key('2'); await x.show([session(1, 'waiting'), session(4, 'finished', { at: soon() })]); await pause(150); assert.equal(await alerting(), '');
  await x.show([session(1, 'waiting'), session(4, 'waiting', { at: 9 })]); await x.b.sees('#alerttitle', 'Task 4'); await x.show([session(1, 'waiting')]); await becomes(alerting, '');
});
test('the dot does not cover the word beside it', async () => { await x.show(Array.from({ length: 9 }, (_, i) => session(i, 'waiting'))); await becomes(dot, 'urgent 9'); assert.ok(await x.b.run("(() => { const b = document.querySelector('[data-tab=sessions]'), r = document.createRange(); r.selectNodeContents(b.lastChild); return r.getBoundingClientRect().left - document.getElementById('dot').getBoundingClientRect().right; })()") >= 3); });
test('an alert never takes over a call, and mute still works', async () => { await x.b.key('2'); await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await x.show([session(2, 'waiting')]); await x.b.sees('#alerttitle', 'Task 2'); assert.equal(await shown(), 'calls'); await x.settled(); await x.b.key('m'); await x.b.sees('#corner', 'Mic muted'); });
test('a long title stays on one line inside its row', async () => { await x.show(Array.from({ length: 9 }, (_, i) => session(i + 1, 'waiting', { title: 'A very long session title that keeps going well past the edge ' + i }))); await x.b.sees('#value', '9'); for (let i = 0; i < 8; i++) await x.b.knob(1); await x.b.sees('#rows .on b', 'A very long session title that keeps going well past the edge 8');
  const r = await x.b.run("(() => { const e = document.querySelector('#rows .on').getBoundingClientRect(), b = document.querySelector('#rows .on b').getBoundingClientRect(), i = document.querySelector('#rows .on i').getBoundingClientRect(); return { h: e.height, inView: e.top >= 139 && e.bottom <= 461, clear: i.right + 8 <= b.left && b.right <= e.right - 10 }; })()"); assert.deepEqual(r, { h: 74, inView: true, clear: true }); });
test('it lists what needs you first, then the most recent, and the other sorts are one tap and remembered', async () => {
  const titles = () => x.b.run("[...document.querySelectorAll('#rows b')].map(e => e.textContent).join()"), sorted = async (k, name, want) => { await x.b.tap(`[data-sort=${k}]`); await x.b.sees('#sorts .on', name); assert.equal(await titles(), want); };
  await x.show([session(1, 'finished', { title: 'Zebra', at: 1 }), session(2, 'finished', { title: 'Apple', at: 7 }), session(3, 'waiting', { title: 'Mango', at: 5 }), session(4, 'working', { title: 'Fig', at: 9 })]); await x.b.sees('#sorts .on', 'Needs you'); await x.b.sees('#rows .on b', 'Mango'); assert.equal(await titles(), 'Mango,Fig,Apple,Zebra');
  await sorted('recent', 'Recent', 'Fig,Apple,Mango,Zebra'); await sorted('app', 'App', 'Mango,Zebra,Fig,Apple'); await sorted('name', 'Name', 'Apple,Fig,Mango,Zebra'); assert.equal(x.saved.sort, 'name'); await x.b.goto(x.web.page()); await x.b.sees('#sorts .on', 'Name');
});
test('the bubble color says which app it is, with no name spelled out, and stays when selected', async () => {
  await x.show([session(1, 'finished', { at: 9 }), session(2, 'finished', { at: 8 }), session(3, 'finished', { at: 7 })]); await x.b.sees('#value', '3'); const looks = () => x.b.run("[...document.querySelectorAll('#rows button')].map(e => getComputedStyle(e).backgroundColor)"), [a, b, c] = await looks(); assert.equal(a, c); assert.notEqual(a, b);
  assert.doesNotMatch(await x.b.text('#rows'), /Claude|Codex/); await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 2'); assert.deepEqual(await looks(), [a, b, c]); assert.match(await x.b.run("getComputedStyle(document.querySelector('#rows .on')).boxShadow"), /inset/);
});
test('the circle on the left shows priority: alert color, finished color, and a ring for working', async () => {
  await x.show([session(1, 'waiting'), session(2, 'finished'), session(3, 'working')]); await x.b.sees('#value', '1');
  const c = await x.b.run("[...document.querySelectorAll('#rows button')].map(e => { const i = e.querySelector('i'), s = getComputedStyle(i), r = i.getBoundingClientRect(), p = e.getBoundingClientRect(), t = e.querySelector('b').getBoundingClientRect(); return { kind: e.className.split(' ')[1], fill: s.backgroundColor, ring: s.boxShadow !== 'none', left: r.left - p.left < 30 && r.right < t.left, middle: Math.abs((r.top + r.bottom) / 2 - (p.top + p.bottom) / 2) <= 1 }; })");
  assert.deepEqual(c.map(x => [x.kind, x.ring, x.left, x.middle]), [['waiting', false, true, true], ['finished', false, true, true], ['working', true, true, true]]); assert.equal(new Set(c.map(x => x.fill)).size, 3); assert.equal(c[2].fill, 'rgba(0, 0, 0, 0)');
});
test('whatever needs you is already selected, so a press opens it, whichever sort is on', async () => {
  await x.show([session(1, 'finished', { at: 9 }), session(2, 'working', { at: 8 }), session(3, 'waiting', { at: 2 })]); await x.b.sees('#value', '1'); await x.b.tap('[data-sort=recent]'); await x.b.sees('#sorts .on', 'Recent'); await x.b.sees('#rows .on b', 'Task 3'); assert.equal(await x.b.run("document.querySelector('#rows b').textContent"), 'Task 1'); await x.b.key('Enter'); await x.b.sees('#note', 'Opened in Claude on your computer.'); assert.deepEqual(x.urls, ['app://open/3']);
});
test('your own pick stays put when the list changes under it', async () => { await x.show([session(1, 'finished', { at: 9 }), session(2, 'finished', { at: 8 })]); await x.b.sees('#rows .on b', 'Task 1'); await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 2'); await x.show([session(4, 'waiting', { at: 10 }), session(1, 'finished', { at: 9 }), session(2, 'finished', { at: 8 })]); await becomes(dot, 'urgent 1'); await x.b.sees('#rows .on b', 'Task 2'); });
