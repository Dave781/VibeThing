// Lists scroll by finger and by knob, and never jump while in use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController } from './setup.mjs';
const x = useController();
const many = (n = 12, o = {}) => Array.from({ length: n }, (_, i) => ({ id: 's' + i, app: i % 2 ? 'Codex' : 'Claude', title: 'Task ' + i, status: 'finished', reason: 'Finished', ago: '3 min ago', at: 100 - i, url: 'app://open/' + i, earlier: [], ...o }));
const top = (id = 'rows') => x.b.run(`document.getElementById('${id}').scrollTop`), wait = ms => new Promise(r => setTimeout(r, ms));
const inView = () => x.b.run("(() => { const v = rows.getBoundingClientRect(), r = document.querySelector('#rows .on').getBoundingClientRect(); return r.top >= v.top - 1 && r.bottom <= v.bottom + 1; })()");
const settle = async (id) => { let a = -1, b = await top(id); while (a !== b) { a = b; await wait(120); b = await top(id); } return b; };

test('a finger scrolls the sessions both ways without opening one', async () => {
  await x.show(many()); await x.b.sees('#value', '12'); assert.equal(await top(), 0); await x.b.swipe('#rows', -200); const down = await settle(); assert.ok(down > 150, 'moved ' + down); for (let i = 0; i < 2; i++) await x.b.swipe('#rows', 260); assert.equal(await settle(), 0); assert.deepEqual(x.urls, []);
});
test('an update while you are scrolled down leaves the list where it is', async () => {
  await x.show(many()); await x.b.sees('#value', '12'); await x.b.swipe('#rows', -240); const at = await settle(); await x.show(many(12, { ago: '4 min ago' })); await x.b.sees('#rows small', 'Finished, 4 min ago'); assert.equal(await top(), at);
});
test('the knob scrolls too, and picks up from what is on screen', async () => {
  await x.show(many()); await x.b.sees('#value', '12'); for (let i = 1; i <= 7; i++) { await x.b.knob(1); await x.b.sees('#rows .on b', 'Task ' + i); assert.equal(await inView(), true); } assert.ok(await top() > 0);
  for (let i = 0; i < 9; i++) await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 11'); for (let i = 0; i < 4; i++) await x.b.swipe('#rows', 260); assert.equal(await settle(), 0); await x.b.knob(1); await x.b.sees('#rows .on b', 'Task 0'); assert.equal(await inView(), true);
});
test('a tap still opens a session after scrolling', async () => { await x.show(many()); await x.b.sees('#value', '12'); await x.b.swipe('#rows', -164); await settle(); await wait(400); const want = await x.b.run("(() => { const v = rows.getBoundingClientRect(); return document.elementFromPoint(v.x + 60, v.y + 120).closest('button').querySelector('b').textContent; })()"); await x.b.run("(() => { const v = rows.getBoundingClientRect(); document.elementFromPoint(v.x + 60, v.y + 120).closest('button').id = 'target'; })()"); await x.b.tap('#target'); await x.b.sees('#note', 'Opened in ' + (Number(want.slice(5)) % 2 ? 'Codex' : 'Claude') + ' on your computer.'); assert.deepEqual(x.urls, ['app://open/' + want.slice(5)]); });
test('pick lists scroll by finger and by knob', async () => {
  await x.set({ devices: { mics: Array.from({ length: 11 }, (_, i) => ({ id: 'm' + i, name: 'Mic ' + i, current: i === 0 })), cameras: [] } }); await x.b.key('2'); await x.b.tap('[data-pick=mic]'); await x.b.sees('#what', 'of 11'); await x.b.swipe('#choices', -180); const at = await settle('choices'); assert.ok(at > 120); await x.refresh(); assert.equal(await top('choices'), at);
  await x.b.knob(1); assert.notEqual(await x.b.text('#choices .on b'), 'Mic 1', 'starts from what is on screen'); await x.b.key('Enter'); await x.b.sees('#callname', 'No call right now');
});
test('a short list does not move or shift its rows', async () => { await x.show(many(2)); await x.b.sees('#value', '2'); const w = await x.b.run('rows.firstChild.offsetWidth'); await x.b.swipe('#rows', -100); assert.equal(await settle(), 0); await x.show(many()); await x.b.sees('#value', '12'); assert.equal(await x.b.run('rows.firstChild.offsetWidth'), w); assert.equal(w, 492); });
