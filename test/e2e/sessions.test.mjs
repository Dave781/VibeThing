// The default screen: Claude and Codex sessions, alerts, and opening one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
const x = useController();
const session = (n, status, o = {}) => ({ id: 's' + n, app: n % 2 ? 'Claude' : 'Codex', title: 'Task ' + n, status, reason: { waiting: 'Needs permission', finished: 'Finished', working: 'Working' }[status], ago: '3 min ago', at: 1, url: 'app://open/' + n, earlier: [], ...o });
const shown = () => x.b.run("[...document.querySelectorAll('section.on')].map(e => e.id).join()");

test('sessions is the first screen, and says when nothing needs you', async () => { assert.equal(await shown(), 'sessions'); await x.b.sees('#clear h1', 'Nothing needs you'); await x.b.sees('#value', '0'); });
test('it counts what needs you, turns the dial coral, and names each app', async () => {
  await x.show([session(1, 'waiting'), session(2, 'waiting'), session(3, 'finished', { earlier: ['s9', 's8'] }), session(4, 'working')]);
  await x.b.sees('#value', '2'); await x.b.sees('#what', 'need you'); await x.b.sees('#badge', '2'); assert.equal(await x.b.run("document.getElementById('dial').className"), 'alert');
  await x.b.sees('#rows button:nth-child(1) small', 'Needs permission, 3 min ago'); await x.b.sees('#rows button:nth-child(2) i', 'Codex'); await x.b.sees('#rows button:nth-child(3) small', 'Finished, 3 min ago, and 2 earlier');
});
test('with only finished sessions it counts those, quietly', async () => { await x.show([session(1, 'finished')]); await x.b.sees('#what', 'finished'); assert.equal(await x.b.run("document.getElementById('dial').className + document.getElementById('badge').className"), 'idle'); });
test('the knob picks a session and a press opens it', async () => {
  await x.show([session(1, 'waiting'), session(2, 'finished')]); await x.b.sees('#rows .on b', 'Task 1'); await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 2'); await x.b.key('Enter');
  await x.b.sees('#note', 'Opened in Codex on your Mac.'); assert.deepEqual(x.urls, ['app://open/2']); assert.equal((await x.log('volume')).length, 0, 'the knob did not change the volume');
});
test('tapping opens a session, and its earlier repeats count as read too', async () => { await x.show([session(1, 'finished', { earlier: ['s7'] })]); await x.b.sees('#value', '1'); await x.b.tap('#rows button'); await x.b.sees('#clear h1', 'Nothing needs you'); assert.deepEqual(x.urls, ['app://open/1']); assert.deepEqual(x.seen, ['s1', 's7']); });
test('on another screen a new one raises an alert that opens it', async () => {
  await x.show([session(1, 'finished')]); await x.b.key('2'); await x.show([session(2, 'waiting'), session(1, 'finished')]); await x.b.sees('#alerttitle', 'Task 2'); await x.b.sees('#alertwhy', 'Codex: needs permission. Tap to open.');
  await x.b.tap('#alert'); await x.b.sees('#note', 'Opened in Codex on your Mac.'); assert.deepEqual(x.urls, ['app://open/2']);
});
test('no alert for what was already there, for work in progress, or on the sessions screen', async () => {
  const alert = () => x.b.run("document.getElementById('alert').className"); await x.show([session(1, 'waiting')]); await x.b.sees('#value', '1'); assert.equal(await alert(), ''); await x.b.key('2'); await x.show([session(1, 'waiting'), session(4, 'working')]); await x.b.sees('#badge', '1'); assert.equal(await alert(), '');
  await x.show([session(1, 'waiting'), session(4, 'finished')]); await x.b.sees('#alerttitle', 'Task 4'); await x.show([session(1, 'waiting')]); await x.b.run("new Promise(r => setTimeout(r, 100))"); assert.equal(await alert(), '', 'goes away once handled');
});
test('an alert never takes over a call, and mute still works', async () => { await x.b.key('2'); await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await x.show([session(2, 'waiting')]); await x.b.sees('#alerttitle', 'Task 2'); assert.equal(await shown(), 'calls'); await x.b.key('m'); await x.b.sees('#micflag', 'Mic muted'); });
test('the back button returns here from anywhere', async () => { for (const k of ['2', '3', '4']) { await x.b.key(k); await x.b.key('Escape'); assert.equal(await shown(), 'sessions'); } });
test('a long title stays on one line inside its row', async () => { await x.show(Array.from({ length: 9 }, (_, i) => session(i + 1, 'waiting', { title: 'A very long session title that keeps going well past the edge ' + i }))); await x.b.sees('#value', '9'); for (let i = 0; i < 8; i++) await x.b.knob(1); await x.b.sees('#rows .on i', 'Claude');
  const r = await x.b.run("(() => { const e = document.querySelector('#rows .on').getBoundingClientRect(), b = document.querySelector('#rows .on b').getBoundingClientRect(), i = document.querySelector('#rows .on i').getBoundingClientRect(); return { h: e.height, inView: e.top >= 78 && e.bottom <= 461, clear: b.right <= i.left }; })()"); assert.deepEqual(r, { h: 88, inView: true, clear: true }); });
