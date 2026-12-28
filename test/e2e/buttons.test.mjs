// Every button on every screen, pressed with a real finger touch, does its own job. The last test fails if a button is added and not listed here.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, what) => { for (let i = 0; i < 200; i++) { if (await f()) return; await wait(20); } assert.fail(what()); };
const LIST = [['1', 'Codex', 'waiting'], ['2', 'Claude', 'finished'], ['3', 'Claude', 'idle']].map(([id, app, status], i) => ({ id, app, title: 'Session ' + id, status, reason: status, ago: 'now', at: Date.now() - i, looked: 0, url: 'app://' + id, earlier: [] }));
const MEETING = { id: 'm', title: 'Design review', when: '10:45 AM, in 9 min', starting: false };
const screen = name => ({ do: 'screen', name }), call = what => ({ do: 'call', what }), set = (name, value) => ({ do: 'setting', name, value }), listed = async x => { await x.show(LIST); await x.b.sees('#rows b', 'Session 1'); }, inCall = async x => { await x.set({ zoom: ZOOM }); await x.b.sees('#callname', 'Zoom call'); await x.settled(); };
const spotify = async x => { await x.b.sees('#title', 'First song'); }, pick = kind => async x => { await finger(x, `[data-pick=${kind}]`); await until(() => x.b.run("document.querySelectorAll('#choices button').length > 1"), () => 'the list did not open'); };
async function finger(x, sel) { // where a finger would land, and only if nothing covers it
  const [px, py, hit] = await x.b.run(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.offsetParent), r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return [x, y, e.contains(document.elementFromPoint(x, y))]; })()`);
  assert.ok(hit, sel + ' is covered'); await x.b.touch('Start', [px, py]); await x.b.touch('End');
}
// Each line: the top buttons to press first, the button, what it must ask the computer for, and anything to set up before.
const THEMES = ['violet', 'aqua', 'luminous', 'violetdark', 'aquadark', 'luminousdark', 'harbor', 'lamplight', 'night'];
const COMPUTER = [
  ['2', '[data-tab=sessions]', screen('sessions')], ['1', '[data-tab=calls]', screen('calls')], ['1', '[data-tab=music]', screen('music')], ['1', '[data-tab=desk]', screen('light')], ['1', '#corner', screen('settings')], ['2', '#corner', call('mic'), inCall], ['23', '#back', screen('calls')],
  ...['needs', 'recent', 'app', 'name'].map(v => ['1', `[data-sort=${v}]`, set('sort', v), listed]), ['1', '#rows button', { do: 'session', id: '1' }, listed], ['1', '#rows button:nth-child(3)', { do: 'session', id: '3' }, listed],
  ['3', '#alert', { do: 'session', id: '1' }, async x => { await x.show([]); await x.show(LIST); await x.b.sees('#alerttitle', 'Session 1'); }], ['1', '#meeting', { do: 'meeting', id: 'm' }, async x => { x.meet(MEETING); await x.b.sees('#meetingtitle', 'Design review'); await x.later(1000); }],
  ['2', '[data-open=zoom]', { do: 'open', app: 'zoom' }], ['2', '[data-open=teams]', { do: 'open', app: 'teams' }], ['2', '#mic', call('mic'), inCall], ['2', '#cam', call('cam'), inCall], ['2', '#hand', call('hand'), inCall], ['2', '#leave', call('leave'), async x => { await inCall(x); await finger(x, '#leave'); await x.b.sees('#leaveword', 'Tap again to leave'); }],
  ['2', '[data-pick=mic]', null, pick('mic')], ['2', '#choices button:nth-child(2)', { do: 'use', kind: 'mic' }, pick('mic')], ['2', '#pickcamera', null, async x => { await inCall(x); await pick('camera')(x); }], ['2', '#choices button:nth-child(2)', { do: 'use', kind: 'camera' }, async x => { await inCall(x); await pick('camera')(x); }],
  ['3', '[data-media=previous]', { do: 'media', key: 'previous' }], ['3', '#play', { do: 'media', key: 'play' }], ['3', '[data-media=next]', { do: 'media', key: 'next' }], ['3', '#speaker', { do: 'mute' }], ['33', '#connect', { do: 'spotify', what: 'connect' }],
  ...[['4', 'light'], ['44', 'camera'], ['444', 'settings']].flatMap(([keys, page]) => ['light', 'camera', 'settings'].map(to => [keys, `#${page} [data-desk=${to}]`, screen(to)])),
  ['4', '#lamp', { do: 'light', on: true }, x => x.b.sees('#lamp', 'Turn lamp on')], ['44', '#autofocus', { do: 'camera', name: 'autofocus' }], ['44', '#autowhite', { do: 'camera', name: 'autowhite' }], ...['auto', 'light', 'dark'].map(v => ['m', `[data-mode=${v}]`, set('mode', v)]), ...THEMES.map(v => ['m', `#schemes [data-theme=${v}]`, set('theme', v)]),
];
const SPOTIFY = [
  ['33', '[data-media=previous]', { do: 'media', key: 'previous', on: 'spotify' }, spotify], ['33', '#play', { do: 'media', key: 'play', on: 'spotify' }, spotify], ['33', '[data-media=next]', { do: 'media', key: 'next', on: 'spotify' }, spotify], ['33', '#like', { do: 'spotify', what: 'like' }, spotify],
  ['33', '#playlists', { do: 'spotify', what: 'lists' }, spotify], ['33', '#choices button', { do: 'spotify', what: 'playlist' }, async x => { await spotify(x); await pick('playlist')(x); }], ['33', '#players', { do: 'spotify', what: 'lists' }, spotify], ['33', '#choices button', { do: 'spotify', what: 'device' }, async x => { await spotify(x); await pick('device')(x); }],
];
for (const [where, rows, options] of [['on this computer', COMPUTER, {}], ['with Spotify connected', SPOTIFY, { spotify: true }]]) describe(where, () => {
  const x = useController(options);
  for (const [keys, sel, want, before] of rows) test(`${sel} from ${keys}${want ? ' asks for ' + Object.values(want).join(' ') : ' opens its list'}`, async () => {
    for (const k of keys) await x.b.key(k); if (before) await before(x); if (!want) return; x.sent.length = 0; await finger(x, sel);
    const asked = () => x.sent.filter(q => Object.entries(want).every(([k, v]) => q[k] === v)).length; await until(asked, () => `asked for ${JSON.stringify(x.sent)}`); await wait(60); assert.equal(asked(), 1, 'once');
  });
  if (!options.spotify) test('the two music sources switch', async () => { await x.b.key('3'); for (const v of ['spotify', 'computer']) { await finger(x, `[data-source=${v}]`); await until(() => x.b.run(`document.querySelector('[data-source=${v}]').className === 'on'`), () => v + ' did not switch'); } });
  if (!options.spotify) test('no button is missing from this list', async () => {
    const known = [...COMPUTER, ...SPOTIFY].map(r => r[1]).concat('[data-source=computer]', '[data-source=spotify]'); await listed(x);
    assert.deepEqual(await x.b.run(`[...document.querySelectorAll('button')].filter(b => !b.closest('#rows') && !${JSON.stringify(known)}.some(q => b.matches(q))).map(b => b.outerHTML.slice(0, 80))`), []);
  });
});
