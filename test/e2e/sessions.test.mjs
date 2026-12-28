// The default screen: Claude and Codex sessions, alerts, and opening one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
const x = useController();
const session = (n, status, o = {}) => ({ id: 's' + n, app: n % 2 ? 'Claude' : 'Codex', title: 'Task ' + n, status, reason: { waiting: 'Needs permission', finished: 'Finished', working: 'Working', idle: 'Reviewed' }[status], ago: '3 min ago', at: 1, url: 'app://open/' + n, earlier: [], ...o });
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
  await x.b.sees('#note', 'Opened in Codex on your computer.'); assert.deepEqual(x.urls, ['app://open/2']); assert.equal((await x.log('volume')).length, 0, 'the knob did not change the volume'); await x.b.sees('#rows .on b', 'Task 1'); // back to what needs you
});
test('tapping opens a session and keeps it in the list as reviewed, and its earlier repeats count as read too', async () => { await x.show([session(1, 'finished', { earlier: ['s7'] })]); await x.b.sees('#value', '1'); await x.b.tap('#rows button'); await x.b.sees('#what', 'All clear'); await x.b.sees('#rows small', 'Reviewed, 3 min ago, and 1 earlier'); assert.deepEqual(x.urls, ['app://open/1']); assert.deepEqual(x.seen, ['s1', 's7']); });
test('once you look at one that needs you, it moves below what finished, and the next press opens the next one', async () => {
  await x.show([session(1, 'waiting', { at: 9 }), session(2, 'waiting', { at: 8 }), session(3, 'finished', { at: 7 }), session(4, 'working', { at: 10 })]); await x.b.sees('#rows .on b', 'Task 1'); await x.b.key('Enter'); await x.b.sees('#value', '1'); await x.b.sees('#rows .on b', 'Task 2'); assert.equal(await titles(), 'Task 2,Task 3,Task 1,Task 4');
  await x.settled(); await x.b.key('Enter'); await x.b.sees('#what', 'finished'); await x.b.sees('#rows .on b', 'Task 3'); await x.settled(); await x.b.key('Enter'); await x.b.sees('#what', 'still waiting'); await x.b.sees('#value', '2'); assert.equal(await titles(), 'Task 1,Task 2,Task 4,Task 3'); assert.deepEqual(x.urls, ['app://open/1', 'app://open/2', 'app://open/3']);
});
test('clearing the bubble keeps every session in the list, and all of them can be scrolled to', async () => {
  await x.show([]); await x.show(Array.from({ length: 40 }, (_, i) => session(i, i < 2 ? 'waiting' : i < 6 ? 'finished' : 'idle', { at: Date.now() - i }))); await becomes(dot, 'urgent 2'); const before = await titles(); await x.b.tap('[data-tab=sessions]'); await becomes(dot, ' ');
  assert.equal(await titles(), before); assert.equal(before.split(',').length, 40); for (let i = 0; i < 39; i++) await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 39'); assert.ok(await x.b.run("(() => { const r = document.querySelector('#rows .on').getBoundingClientRect(), v = rows.getBoundingClientRect(); return r.top >= v.top - 1 && r.bottom <= v.bottom + 1; })()"));
});
test('two quick presses open one session, not the next one too', async () => {
  await x.show([session(1, 'waiting', { at: 9 }), session(2, 'waiting', { at: 8 })]); await x.b.sees('#rows .on b', 'Task 1'); await x.b.key('Enter'); await x.b.sees('#rows .on b', 'Task 2'); await x.b.key('Enter'); await x.b.tap('#rows button'); await pause(150); assert.deepEqual(x.urls, ['app://open/1']); await x.settled(); await x.b.key('Enter'); await x.b.sees('#what', 'still waiting'); assert.deepEqual(x.urls, ['app://open/1', 'app://open/2']);
});
test('opening one that has nothing new keeps your place in the list', async () => {
  await x.show(Array.from({ length: 12 }, (_, i) => session(i, 'idle', { reason: 'Reviewed', at: 100 - i }))); await x.b.sees('#rows .on b', 'Task 0'); for (let i = 0; i < 8; i++) await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 8'); await x.b.key('Enter'); await x.b.sees('#note', 'Opened in Codex on your computer.'); await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 9');
});
test('on another screen a new one raises an alert that opens it', async () => {
  await x.show([session(1, 'finished')]); await x.b.key('2'); await x.show([session(2, 'waiting'), session(1, 'finished')]); await x.b.sees('#alerttitle', 'Task 2'); await x.b.sees('#alertwhy', 'Needs permission. Tap to open.'); assert.equal(await x.b.run("document.getElementById('alert').className"), 'on codex');
  await x.b.tap('#alert'); await x.b.sees('#note', 'Opened in Codex on your computer.'); assert.deepEqual(x.urls, ['app://open/2']);
});
const titles = () => x.b.run("[...document.querySelectorAll('#rows b')].map(e => e.textContent).join()");
const dot = () => x.b.run("document.getElementById('dot').className + ' ' + document.getElementById('dot').textContent"), alerting = () => x.b.run("document.getElementById('alert').className"), pause = ms => new Promise(r => setTimeout(r, ms));
const becomes = async (f, want) => { let got; for (let i = 0; i < 100; i++) { got = await f(); if (got === want) return; await pause(20); } assert.equal(got, want); };
const soon = () => Date.now() + 1000; // after the screen started, so it is news
test('the dot flashes amber when you are needed, on every screen, and is solid blue when something finished', async () => {
  await x.show([]); await x.show([session(1, 'finished', { at: soon() })]); await becomes(dot, 'done 1'); const look = () => x.b.run("(() => { const c = getComputedStyle(document.getElementById('dot')); return [c.backgroundColor, c.animationName].join(' ') })()"), done = await look(); assert.equal(done, 'rgb(37, 125, 224) none');
  await x.show([session(1, 'finished', { at: soon() }), session(2, 'waiting'), session(3, 'waiting')]); await becomes(dot, 'urgent 2'); assert.equal(await look(), 'rgb(251, 179, 21) flash');
  for (const k of ['2', '3', '4', 'm']) { await x.b.key(k); assert.equal(await dot(), 'urgent 2', 'screen ' + k); }
});
test('it flashes less than three times a second, the safe limit for flashing, and in steps, which the device draws with less work than a fade', async () => {
  await x.show([session(2, 'waiting')]); await becomes(dot, 'urgent 1'); assert.ok(await x.b.run("parseFloat(getComputedStyle(document.getElementById('dot')).animationDuration)") > 1 / 3);
  assert.equal(await x.b.run("(() => { const e = document.getElementById('dot'), [a] = e.getAnimations(), all = new Set(); a.pause(); for (let t = 0; t < 1200; t += 20) { a.currentTime = t; all.add(getComputedStyle(e).opacity); } return all.size; })()"), 2);
});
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
test('the dot does not cover the word beside it', async () => { for (const n of [9, 12]) { await x.show(Array.from({ length: n }, (_, i) => session(i, 'waiting'))); await becomes(dot, 'urgent ' + n); assert.ok(await x.b.run("(() => { const b = document.querySelector('[data-tab=sessions]'), r = document.createRange(); r.selectNodeContents(b.lastChild); return r.getBoundingClientRect().left - document.getElementById('dot').getBoundingClientRect().right; })()") >= 3); } });
test('an alert never takes over a call, and mute still works', async () => { await x.b.key('2'); await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await x.show([session(2, 'waiting')]); await x.b.sees('#alerttitle', 'Task 2'); assert.equal(await shown(), 'calls'); await x.settled(); await x.b.key('m'); await x.b.sees('#corner', 'Mic muted'); });
test('a long title stays on one line inside its row', async () => { await x.show(Array.from({ length: 9 }, (_, i) => session(i + 1, 'waiting', { title: 'A very long session title that keeps going well past the edge ' + i }))); await x.b.sees('#value', '9'); for (let i = 0; i < 8; i++) await x.b.knob(1); await x.b.sees('#rows .on b', 'A very long session title that keeps going well past the edge 8');
  const r = await x.b.run("(() => { const e = document.querySelector('#rows .on').getBoundingClientRect(), b = document.querySelector('#rows .on b').getBoundingClientRect(), i = document.querySelector('#rows .on i').getBoundingClientRect(), v = rows.getBoundingClientRect(); return { h: e.height, inView: e.top >= v.top - 1 && e.bottom <= v.bottom + 1, clear: i.right + 8 <= b.left && b.right <= e.right - 10 }; })()"); assert.deepEqual(r, { h: 74, inView: true, clear: true }); });
test('it lists what needs you first, then what finished, then the rest, and the other sorts are one tap and remembered', async () => {
  const sorted = async (k, name, want) => { await x.b.tap(`[data-sort=${k}]`); await x.b.sees('#sorts .on', name); assert.equal(await titles(), want); };
  await x.show([session(1, 'finished', { title: 'Zebra', at: 1 }), session(2, 'finished', { title: 'Apple', at: 7 }), session(3, 'waiting', { title: 'Mango', at: 5 }), session(4, 'working', { title: 'Fig', at: 9 })]); await x.b.sees('#sorts .on', 'Needs you'); await x.b.sees('#rows .on b', 'Mango'); assert.equal(await titles(), 'Mango,Apple,Zebra,Fig');
  await sorted('recent', 'Recent', 'Fig,Apple,Mango,Zebra'); await sorted('app', 'App', 'Mango,Zebra,Fig,Apple'); await sorted('name', 'Name', 'Apple,Fig,Mango,Zebra'); assert.equal(x.saved.sort, 'name'); await x.b.goto(x.web.page()); await x.b.sees('#sorts .on', 'Name');
});
test('the bubble color says which app it is, with no name spelled out, and stays when selected', async () => {
  await x.show([session(1, 'finished', { at: 9 }), session(2, 'finished', { at: 8 }), session(3, 'finished', { at: 7 })]); await x.b.sees('#value', '3'); const looks = () => x.b.run("[...document.querySelectorAll('#rows button')].map(e => getComputedStyle(e).backgroundColor)"), [a, b, c] = await looks(); assert.equal(a, c); assert.notEqual(a, b);
  assert.doesNotMatch(await x.b.text('#rows'), /Claude|Codex/); await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 2'); assert.deepEqual(await looks(), [a, b, c]); assert.match(await x.b.run("getComputedStyle(document.querySelector('#rows .on')).boxShadow"), /inset/);
});
test('the mark on the left means what it does in the Claude app: an amber, blue, or gray dot, and an empty ring when nothing is pending', async () => {
  await x.show([session(1, 'waiting'), session(2, 'finished'), session(6, 'waiting', { reviewed: true }), session(3, 'working'), session(4, 'idle')]); await x.b.sees('#value', '1');
  const c = await x.b.run("[...document.querySelectorAll('#rows button')].map(e => { const i = e.querySelector('i'), s = getComputedStyle(i), r = i.getBoundingClientRect(), p = e.getBoundingClientRect(), t = e.querySelector('b').getBoundingClientRect(); return { kind: e.className.split(' ')[1], fill: s.backgroundColor, still: s.animationName === 'none', wide: r.width, left: r.left - p.left < 30 && r.right < t.left, middle: Math.abs((r.top + r.bottom) / 2 - (p.top + p.bottom) / 2) <= 1 }; })");
  assert.deepEqual(c.map(x => [x.kind, x.fill]), [['waiting', 'rgb(251, 179, 21)'], ['finished', 'rgb(37, 125, 224)'], ['waiting', 'rgb(251, 179, 21)'], ['working', 'rgb(135, 135, 135)'], ['idle', 'rgba(0, 0, 0, 0)']]); assert.ok(c.every(x => x.still && x.left && x.middle)); assert.ok(c[2].wide < c[0].wide, 'smaller once you have looked at it');
  assert.match(await x.b.run("getComputedStyle(document.querySelector('#rows .idle i')).boxShadow"), /inset/);
});
test('whatever needs you is already selected, so a press opens it, whichever sort is on', async () => {
  await x.show([session(1, 'finished', { at: 9 }), session(2, 'working', { at: 8 }), session(3, 'waiting', { at: 2 })]); await x.b.sees('#value', '1'); await x.b.tap('[data-sort=recent]'); await x.b.sees('#sorts .on', 'Recent'); await x.b.sees('#rows .on b', 'Task 3'); assert.equal(await x.b.run("document.querySelector('#rows b').textContent"), 'Task 1'); await x.b.key('Enter'); await x.b.sees('#note', 'Opened in Claude on your computer.'); assert.deepEqual(x.urls, ['app://open/3']);
});
test('with nothing new that needs you, the first finished one is selected, then the first row', async () => {
  const list = [session(4, 'working', { at: 9 }), session(1, 'waiting', { at: 8, reviewed: true }), session(2, 'finished', { at: 7 }), session(3, 'finished', { at: 6 })];
  await x.show(list); await x.b.sees('#value', '2'); await x.b.tap('[data-sort=recent]'); await x.b.sees('#sorts .on', 'Recent'); await x.b.sees('#rows .on b', 'Task 2'); await x.show(list.slice(0, 2)); await x.b.sees('#what', 'still waiting'); await x.b.sees('#rows .on b', 'Task 4');
});
test('with 60 sessions the knob only moves the highlight, and nothing in the list is rebuilt', async () => {
  await x.show(Array.from({ length: 60 }, (_, i) => session(i, 'idle', { at: 100 - i }))); await x.b.sees('#rows button:last-child b', 'Task 59');
  await x.b.run("window.changes = new Set(); new MutationObserver(l => l.forEach(m => changes.add(m.type + ' ' + m.target.tagName))).observe(rows, { subtree: true, childList: true, characterData: true, attributes: true })"); for (let i = 0; i < 5; i++) await x.b.knob(1);
  await x.b.sees('#rows .on b', 'Task 5'); assert.deepEqual(await x.b.run('[...changes]'), ['attributes BUTTON']); assert.equal(await x.b.run("document.querySelectorAll('#rows .on').length"), 1);
});
test('your own pick stays put when the list changes under it', async () => { await x.show([session(1, 'finished', { at: 9 }), session(2, 'finished', { at: 8 })]); await x.b.sees('#rows .on b', 'Task 1'); await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 2'); await x.show([session(4, 'waiting', { at: 10 }), session(1, 'finished', { at: 9 }), session(2, 'finished', { at: 8 })]); await becomes(dot, 'urgent 1'); await x.b.sees('#rows .on b', 'Task 2'); });
