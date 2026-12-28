// Finger taps, with real touch input on the real page.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
afterEach(() => x.b.touch('Cancel')); // before the page goes away: a test that fails must not leave its finger down for the next one
const x = useController();
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, want) => { let got; for (let i = 0; i < 100; i++) { got = await f(); if (got === want) return; await wait(20); } assert.equal(got, want); };
const marked = () => x.b.run("[...document.querySelectorAll('[data-down]')].map(e => e.id || e.textContent).join()"), pressed = () => x.b.run('pressed.splice(0).join()');
const tap = async at => { await x.b.touch('Start', at); await x.b.touch('End'); }, drag = async (...spots) => { await x.b.touch('Start', spots[0]); for (const at of spots.slice(1)) await x.b.touch('Move', at); };
const middle = sel => x.b.run(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);

// Things of our own on top of the page, so every distance is exact however the page looks. pressed lists each click on them, or between them.
const at = (left, top, width = 100, height = 60) => `style="position: absolute; left: ${left}px; top: ${top}px; width: ${width}px; height: ${height}px"`, button = (id, left, top, more = '') => `<button id="${id}" ${at(left, top)} ${more}>${id}</button>`;
const bench = html => x.b.run(`(() => { const d = document.createElement('div'); d.id = 'bench'; d.style = 'position: fixed; left: 0; top: 0; width: 800px; height: 480px; background: #000; z-index: 9'; d.innerHTML = ${JSON.stringify(html)}; document.body.append(d);
  window.pressed = []; d.onclick = e => { const b = e.target.closest('button') || e.target; pressed.push(b.id || b.textContent); }; })()`);
const scroll = id => x.b.run(`new Promise(done => { ${id}.addEventListener('scroll', () => done(), { once: true }); ${id}.scrollTop = ${id}.scrollTop ? 0 : 30; })`); // a little down, or back up

test('a tap presses once, and the button looks pressed before the finger lifts', async () => {
  await bench(button('a', 100, 100)); await x.b.run("bench.addEventListener('touchstart', () => { window.atOnce = a.matches('[data-down]'); })"); await x.b.touch('Start', [150, 130]); await until(marked, 'a'); assert.equal(await x.b.run('atOnce'), true); assert.equal(await pressed(), '');
  await x.b.touch('End'); assert.equal(await pressed(), 'a'); assert.equal(await marked(), ''); await tap([150, 130]); await tap([150, 130]); assert.equal(await pressed(), 'a,a');
});
test('a finger that rests still presses, once', async () => { // contextmenu is Chrome deciding that this is a long press, after which it drops the tap
  await bench(button('a', 100, 100)); await x.b.run("bench.oncontextmenu = () => { window.then = a.matches('[data-down]'); }"); await x.b.rest([150, 130], 900); assert.equal(await x.b.run('window.then'), true); assert.equal(await pressed(), 'a');
});
test('a finger that rolls still presses, on the button or up to 24 px off it', async () => {
  await bench(button('a', 100, 100)); for (const spots of [[[140, 130], [150, 130], [160, 130]], [[150, 120], [150, 130], [150, 140]], [[190, 130], [205, 130], [222, 130]], [[190, 150], [200, 165], [214, 174]]]) { await drag(...spots); await x.b.touch('End'); assert.equal(await pressed(), 'a', 'rolled to ' + spots[2]); }
});
test('moving further off cancels, even if the finger comes back', async () => {
  await bench(button('a', 100, 100) + button('b', 230, 100)); await drag([190, 130], [210, 130], [228, 130]); await until(marked, ''); await x.b.touch('Move', [150, 130]); await x.b.touch('End'); assert.equal(await pressed(), '');
  await drag([150, 130], [200, 130], [280, 130]); await x.b.touch('End'); assert.equal(await pressed(), '', 'not the button it ended on either');
  await drag([88, 130], [74, 130]); await x.b.touch('End'); assert.equal(await pressed(), '', 'a slide too short for Chrome to report until the finger lifts');
});
test('a hand resting on a button for more than two seconds is not a press', async () => {
  await bench(button('a', 100, 100)); await x.b.touch('Start', [150, 130]); await x.later(1900); await x.b.touch('End'); assert.equal(await pressed(), 'a'); await x.b.touch('Start', [150, 130]); await x.later(2100); await x.b.touch('End'); assert.equal(await pressed(), '');
});
test('one tap is one press even in a browser that presses by itself as well', async () => {
  await bench(button('a', 100, 100)); await x.b.run("Event.prototype.preventDefault = () => {}; window.own = 0; addEventListener('click', e => { if (e.isTrusted) own++; }, true)"); await tap([150, 130]); await until(() => x.b.run('own'), 1); assert.equal(await pressed(), 'a');
});
test('a near miss presses the nearest button, and a clear miss presses nothing', async () => {
  await bench(button('a', 100, 100) + button('b', 220, 100)); for (const [spot, want] of [[[86, 130], 'a'], [[150, 174], 'a'], [[150, 86], 'a'], [[206, 130], 'a'], [[214, 130], 'b'], [[206, 166], 'a'], [[80, 130], ''], [[150, 180], ''], [[400, 300], '']]) { await tap(spot); assert.equal(await pressed(), want, 'at ' + spot); }
});
test('a near miss never reaches a button under a card, or one scrolled out of its list', async () => {
  await bench(button('a', 100, 100) + `<div id="card" ${at(90, 90, 200, 200)}></div>` + button('b', 400, 40) + `<div id="box" ${at(400, 110, 100, 100).slice(0, -1)}; overflow-y: scroll">${[1, 2, 3].map(n => `<button style="display: block; width: 80px; height: 60px">row ${n}</button>`).join('')}</div>`);
  for (const spot of [[150, 130], [96, 130], [84, 130]]) { await tap(spot); assert.equal(await pressed(), '', 'at ' + spot); }
  await scroll('box'); await x.later(1000); await tap([440, 107]); assert.equal(await pressed(), 'row 1', 'half hidden, and nearer than b'); await tap([440, 102]); assert.equal(await pressed(), 'b');
});
test('a disabled button does nothing, and neither does its neighbor', async () => {
  await bench(button('off', 100, 100, 'disabled') + button('b', 210, 100)); await x.b.touch('Start', [195, 130]); assert.equal(await marked(), ''); await x.b.touch('End'); assert.equal(await pressed(), ''); await tap([202, 130]); assert.equal(await pressed(), 'b', 'between the two, the one that works');
  await x.b.touch('Start', [260, 130]); await until(marked, 'b'); await x.b.run('b.disabled = true'); await x.b.touch('End'); assert.equal(await pressed(), '', 'switched off under the finger');
});
test('a card that comes up under the finger is never pressed', async () => {
  const card = () => x.b.run(`bench.insertAdjacentHTML('beforeend', '<button id="card" ${at(0, 0, 800, 480)}></button>')`), under = async (spot, want) => { await x.b.touch('Start', spot); await card(); await x.b.touch('End'); assert.equal(await pressed(), want, 'at ' + spot); await x.b.run('card.remove()'); };
  await bench(button('a', 100, 100) + button('off', 100, 200, 'disabled') + `<input type="range" disabled ${at(300, 100)}>`); await under([150, 130], 'a'); await under([400, 400], ''); await under([150, 230], ''); await under([350, 130], '');
});
test('a button swapped out under the finger is pressed only if the new one is the same', async () => {
  const row = (words, top = 100) => `<button ${at(100, top)}>${words}</button>`, swap = async (spot, before, after, want) => { await x.b.run(`bench.innerHTML = ${JSON.stringify(before)}`); await x.b.touch('Start', spot); await x.b.run(`bench.innerHTML = ${JSON.stringify(after)}`); await x.b.touch('End'); assert.equal(await pressed(), want, before + ' to ' + after); };
  await bench(''); const on = [150, 130], beside = [90, 130]; await swap(on, button('a', 100, 100), button('a', 100, 100), 'a'); await swap(on, button('a', 100, 100), button('b', 100, 100).replace('>b<', '>a<'), ''); await swap(on, button('a', 100, 100), '', '');
  await swap(on, row('One') + row('Two', 170), row('One') + row('Two', 170), 'One'); await swap(on, row('One') + row('Two', 170), row('Two') + row('One', 170), ''); await swap(beside, row('One'), row('One'), 'One'); await swap(beside, row('One'), row('Two'), '');
});
test('a button that is hidden, or says something else by the time the finger lifts, is not pressed', async () => {
  await bench(button('a', 100, 100) + button('b', 300, 100)); await x.b.touch('Start', [150, 130]); await x.b.run("a.textContent = 'other'"); await x.b.touch('End'); assert.equal(await pressed(), ''); await x.b.touch('Start', [350, 130]); await x.b.run("b.style.display = 'none'"); await x.b.touch('End'); assert.equal(await pressed(), '');
});
test('sliders, links, and the mouse are left to the browser, and so is the setup page', async () => {
  await bench(`<input id="slider" type="range" onchange="pressed.push('slid')" ${at(100, 100, 200)}><a id="link" href="#" ${at(100, 200)}>a link</a>` + button('a', 327, 100) + button('b', 500, 100));
  await tap([700, 400]); await x.b.run('slider.disabled = true'); await tap([150, 130]); await x.b.run('slider.disabled = false'); assert.equal(await pressed(), ''); // touched before, and off for a while
  await drag([150, 130], [200, 130], [250, 190]); assert.equal(await marked(), ''); await x.b.touch('End'); assert.equal(await pressed(), 'slid'); await tap([150, 230]); assert.equal(await pressed(), 'link'); await tap([311, 130]); assert.equal(await pressed(), '', 'nearer to the slider than to a');
  await x.b.tap('#b'); assert.equal(await pressed(), 'b'); await x.b.goto(x.web.setupPage()); await x.b.sees('h1', 'Connect Spotify'); await x.b.run("document.querySelector('form button').scrollIntoView({ block: 'center' })"); await x.b.touch('Start', await middle('form button')); assert.equal(await marked(), ''); await x.b.touch('End'); await until(() => x.b.run('document.activeElement.id'), 'id'); // the form asks for the Client ID
});

// The same on the real screens.
const sessions = n => Array.from({ length: n }, (_, i) => ({ id: 's' + i, app: i % 2 ? 'Codex' : 'Claude', title: 'Task ' + i, status: 'finished', reason: 'Finished', ago: '3 min ago', at: 100 - i, url: 'app://open/' + i, earlier: [] }));
const top = () => x.b.run('rows.scrollTop'), still = async () => { let a, b = await top(); do { a = b; await wait(120); b = await top(); } while (a !== b); };
// Nothing has opened so far, and a tap on the first row that is wholly in view opens just that one.
const opens = async () => {
  assert.deepEqual(x.urls, []);
  const [left, y, title] = await x.b.run("(() => { const v = rows.getBoundingClientRect().top, b = [...rows.querySelectorAll('button')].find(b => b.getBoundingClientRect().top >= v), r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, b.querySelector('b').textContent]; })()"), n = title.slice(5);
  await tap([left, y]); await x.b.sees('#note.on', `Opened in ${n % 2 ? 'Codex' : 'Claude'} on your computer.`); assert.deepEqual(x.urls, ['app://open/' + n]);
};
test('scrolling the sessions opens none, even where the list cannot move, and a tap opens one', async () => {
  await x.show(sessions(12)); await x.b.sees('#value', '12'); const [left, y] = await middle('#rows button:nth-child(2)'), pull = async by => { await drag([left, y], [left, y + by / 4], [left, y + by / 2], [left, y + by]); await until(marked, ''); };
  await pull(40); assert.equal(await top(), 0); await x.b.touch('End'); await pull(-40); await until(async () => await top() > 0, true); await x.b.touch('End'); await still(); await opens();
});
test('a finger that stops a gliding list opens nothing', async () => {
  await x.show(sessions(40)); await x.b.sees('#value', '40'); const [left, y] = await middle('#rows'), glides = async () => { const lifted = await top(); for (let i = 0; i < 10; i++) { if (await top() > lifted) return true; await wait(10); } return false; };
  const flick = async () => { await drag(...[90, 60, 30, 0, -30, -60, -90].map(by => [left, y + by])); await x.b.touch('End'); return glides(); }; for (let i = 0; !await flick(); i++) assert.ok(i < 5, 'the list never glided'); // a flick now and then does not
  await tap([left, y]); await still(); await opens();
});
test('a list that moves cancels a press on its rows, and on nothing else', async () => {
  await x.show(sessions(12)); await x.b.sees('#value', '12'); const row = await middle('#rows button:nth-child(2)'), name = await middle('[data-sort=name]'), recent = await middle('[data-sort=recent]');
  await x.b.touch('Start', row); await until(async () => (await marked()).startsWith('Task 1'), true); await scroll('rows'); await until(marked, ''); await x.b.touch('End'); await x.b.touch('Start', name); await scroll('rows'); await x.b.touch('End'); await x.b.sees('#sorts .on', 'Name');
  await x.b.run('Date.now = (t => () => t)(Date.now())'); await scroll('rows'); await tap(row); await tap(recent); await x.b.sees('#sorts .on', 'Recent'); await x.later(100); await opens(); // the page's clock stands still, so the list has always moved just now, however slow the test
});
test('a finger chooses from a list, once', async () => {
  await x.b.key('2'); await tap(await middle('[data-pick=mic]')); await x.b.sees('#pickname', 'Choose a microphone'); await tap(await middle('#choices button:nth-child(2)')); await x.b.sees('#micname', 'Laptop mic'); assert.deepEqual((await x.log('mic.use')).map(c => c.device), ['m2']);
});
test('in a call, one tap is one press', async () => {
  const sent = async () => (await x.log('call')).map(c => c.what).join(), press = async id => tap(await middle(id)); await x.set({ zoom: ZOOM }); await x.b.sees('#callname', 'Zoom call'); await x.settled();
  await press('#leave'); await x.b.sees('#leave', 'Tap again to leave'); await press('#mic'); await x.b.sees('#mic', 'Muted'); assert.equal(await sent(), 'mic'); await press('#leave'); await x.b.sees('#callname', 'No call right now'); assert.equal(await sent(), 'mic,leave');
});
test('a finger resting on Settings when a call starts never reaches the mic', async () => {
  await x.b.sees('#corner', 'Settings'); await x.b.touch('Start', await middle('#corner')); await until(marked, 'corner'); await x.set({ zoom: { ...ZOOM, muted: true } }); await x.b.sees('#corner', 'Mic muted'); await x.settled(); await x.b.touch('End');
  await tap(await middle('#hand')); await x.b.sees('#hand', 'Lower hand'); assert.deepEqual((await x.log('call')).map(c => c.what), ['hand']);
});
test('a second finger cancels', async () => { // the last test, because after a second finger Chrome's test input no longer reaches the pages opened next
  await bench(button('a', 100, 100) + button('b', 300, 100)); await x.b.touch('Start', [150, 130]); await until(marked, 'a'); await x.b.touch('Start', [150, 130], [350, 130]); await until(marked, ''); await x.b.touch('End'); assert.equal(await pressed(), ''); await tap([350, 130]); assert.equal(await pressed(), 'b', 'and the next tap works');
});
