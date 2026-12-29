// Volume, music, light, webcam, layout, and what is drawn when.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
import { THEMES } from '../../lib/controller.mjs';
const x = useController();
const until = async (f, want) => { let got; for (let i = 0; i < 100; i++) { got = await f(); if (got === want) return; await new Promise(r => setTimeout(r, 20)); } assert.equal(got, want); };
const session = (n, status, o = {}) => ({ id: 's' + n, app: n % 2 ? 'Claude' : 'Codex', title: 'Task ' + n, status, reason: 'Needs permission', ago: '3 min ago', at: 100 - n, url: 'u', earlier: [], ...o });
// Looks at every screen: with nothing going on, then with sessions, music, and a meeting, then in a call.
async function everywhere(look) {
  const over = () => { x.meet(null); return until(() => x.b.run("document.getElementById('meeting').className"), ''); }, visit = async (when, keys) => { for (const k of keys) { await x.b.key(k); await look(`${when}, button ${k}`); } };
  await visit('quiet', ['1', '2', '3', '3', '4', '4', '4', 'm']);
  await x.show(['waiting', 'finished', 'working', 'idle'].map((status, n) => session(n, status))); x.web.setMedia({ playing: true, title: 'A song with a title on two lines', artist: 'A band', app: 'Player' }); x.controller.state.calendar = 'denied'; x.controller.push(); await visit('busy', ['1', '2', '3']);
  const soon = { id: 'm', title: 'Design review', when: '10:45 AM, in 9 min', starting: false }; x.meet(soon); await until(() => x.b.run("document.getElementById('meeting').className"), 'on'); await visit('a meeting coming up', ['1', '2', '3', '3', '4', '4', '4']); x.meet({ ...soon, starting: true, title: 'A meeting with a long name that needs a second line' }); await until(() => x.b.run("document.getElementById('meeting').className"), 'on now big'); await look('a meeting starting');
  await over(); await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await look('joining'); await visit('in a call', ['3', '3', '4', '4', '4', '2']); await x.settled(); await x.b.tap('#leave'); await look('leaving'); x.meet(soon); await until(() => x.b.run("document.getElementById('meeting').className"), 'on'); await look('a meeting coming up in a call'); await over();
  await x.b.tap('[data-pick=camera]'); await look('choosing a camera');
}

test('the knob changes the volume', async () => { await x.b.key('2'); await x.b.sees('#value', '50'); await x.b.knob(1); await x.b.sees('#value', '52'); await x.b.knob(-1); await x.b.sees('#value', '50'); assert.deepEqual((await x.log('volume')).map(x => x.value), [52, 50]); });
test('music shows the track and sends the right keys', async () => {
  await x.b.key('3'); await x.b.sees('#title', 'Nothing playing'); x.web.setMedia({ playing: true, title: 'Song <b>', artist: 'Band', app: 'Player' }); await x.b.sees('#title', 'Song <b>'); await x.b.sees('#artist', 'Band'); await x.b.sees('#source', 'Player'); await x.b.sees('#play', 'Pause');
  await x.b.tap('[data-media=next]'); await x.b.tap('[data-media=previous]'); await x.b.key('Enter'); await x.b.tap('#speaker'); await x.b.sees('#speaker', 'Muted'); assert.deepEqual((await x.log('media')).map(x => x.value), [17, 18, 16]);
});
test('the light turns on and dims', async () => { await x.b.key('4'); await x.b.sees('#value', '35'); await x.b.key('Enter'); await x.b.sees('#lamp', 'Lamp is on'); await x.b.knob(-1); await x.b.sees('#value', '31'); assert.equal((await x.log('litra.brightness')).at(-1).value, 92); });
test('Desk switches to the webcam, which zooms and resets', async () => { await x.b.key('4'); await x.b.sees('#what', 'Brightness'); await x.b.key('4'); await x.b.sees('#value', '1.0x'); await x.b.knob(1); await x.b.sees('#value', '1.1x'); await x.b.key('Enter'); await x.b.sees('#value', '1.0x'); await x.b.tap('#autofocus'); await x.b.sees('#autofocus', 'Autofocus is off'); });
test('no text is cut off or off screen', async () => {
  // Height only counts where the element hides its overflow. The large number's font is simply taller than its line.
  const cut = `[...document.querySelectorAll('section.on button, section.on label, section.on h1, section.on p, nav button, #back, #meeting, #meeting *, #reading *')].filter(e => {
    const r = e.getBoundingClientRect(), c = getComputedStyle(e); if (!r.width) return false;
    return e.scrollWidth > e.clientWidth + 1 && c.display !== 'inline' || (e.tagName === 'BUTTON' || c.overflow === 'hidden') && e.scrollHeight > e.clientHeight + 3 || r.left < 0 || r.right > 800 || r.bottom > 480;
  }).map(e => e.id || e.textContent)`;
  await everywhere(async name => assert.deepEqual(await x.b.run(cut), [], name));
});
test('every button is at least 60 px both ways, with 10 px between it and the next', async () => {
  const tight = `(() => { const hit = [...document.querySelectorAll('button')].map(b => [b, b.getBoundingClientRect()]).filter(([b, r]) => r.width && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))), name = b => b.id || b.textContent;
    return hit.filter(([, r]) => r.width < 60 || r.height < 60).map(([b, r]) => name(b) + ' is ' + r.width + ' by ' + r.height).concat(hit.flatMap(([a, p], i) => hit.slice(i + 1).filter(([, q]) => Math.max(q.left - p.right, p.left - q.right, q.top - p.bottom, p.top - q.bottom) < 9.9).map(([b]) => name(a) + ' and ' + name(b)))); })()`;
  await everywhere(async name => assert.deepEqual(await x.b.run(tight), [], name));
});
test('an update redraws only the screen you are on, and the others are right when you open them', async () => {
  await x.b.key('2'); await x.b.run("window.drawn = new Set(); document.querySelectorAll('section:not(.on)').forEach(e => new MutationObserver(() => drawn.add(e.id)).observe(e, { subtree: true, childList: true, characterData: true, attributes: true }))");
  await x.show([session(1, 'waiting')]); x.web.setMedia({ playing: true, title: 'New song', artist: 'Band', app: 'Player' }); await x.set({ litra: { connected: true, on: true, brightness: 250, temperature: 3000 }, output: { connected: true, name: 'Speakers', volume: 70, muted: false } }); await x.b.sees('#value', '70'); await x.b.sees('#dot', '1'); assert.deepEqual(await x.b.run('[...drawn]'), []);
  await x.b.key('1'); await x.b.sees('#rows .on b', 'Task 1'); await x.b.key('3'); await x.b.sees('#title', 'New song'); await x.b.key('4'); await x.b.sees('#lamp', 'Lamp is on'); await x.b.sees('#warmthname', 'Warmth, 3000 K');
});
test('a button shows that a finger is on it, whatever its color', async () => {
  // How bright the button is on screen, from a picture of the page.
  const bright = async q => { const shot = (await x.b.screenshot()).toString('base64'); return x.b.run(`new Promise(done => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'), g = c.getContext('2d'), r = document.querySelector('${q}').getBoundingClientRect(); c.width = r.width; c.height = r.height; g.drawImage(i, -r.x, -r.y); const d = g.getImageData(0, 0, c.width, c.height).data; done(d.reduce((t, v, n) => n % 4 === 3 ? t : t + v, 0) / d.length * 4 / 3); }; i.src = 'data:image/png;base64,${shot}'; })`); };
  const pressed = async q => { const before = await bright(q); await x.b.run(`document.querySelector('${q}').dataset.down = ''`); const after = await bright(q); await x.b.run(`delete document.querySelector('${q}').dataset.down`); assert.ok(Math.abs(after - before) > 20, `${q}: ${before.toFixed()} to ${after.toFixed()}`); };
  for (const name of ['harbor', 'violet']) {
    await x.controller.run({ do: 'setting', name: 'theme', value: name }); await until(() => x.b.run('document.documentElement.dataset.theme'), name); await x.show([session(1, 'waiting')]); await x.b.key('1'); await x.b.sees('#rows .on b', 'Task 1'); for (const q of ['[data-tab=sessions]', '[data-tab=music]', '[data-sort=needs]', '[data-sort=name]', '#rows .on']) await pressed(q);
    await x.set({ zoom: { ...ZOOM, muted: true, camera: false } }); await x.b.key('2'); await x.b.sees('#mic', 'Muted'); for (const q of ['#mic', '#cam', '#leave', '#back']) await pressed(q); await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await pressed('#mic'); await x.set({ zoom: { running: true, inCall: false } }); await x.b.sees('#corner', 'Settings');
  }
});
test('the mark fills the screen until the first state arrives', async () => {
  const mark = () => x.b.run("!!document.getElementById('boot') && getComputedStyle(document.getElementById('boot')).display !== 'none'"); assert.equal(await mark(), false); await x.b.goto('about:blank'); await x.b.goto(x.web.page().split('#')[0]); // without its key the page gets no state
  await until(mark, true); assert.equal(await x.b.run("[[5, 5], [400, 240], [790, 470]].every(([x, y]) => document.elementFromPoint(x, y).closest('#boot'))"), true); await x.b.goto('about:blank'); await x.b.goto(x.web.page()); await x.b.sees('#what', 'All clear'); assert.equal(await mark(), false);
});
test('the Back button never touches the dial or its words', async () => {
  await x.set({ zoom: ZOOM });
  for (const k of ['2', '3', '3', '4', '4', '4']) { await x.b.key(k); assert.deepEqual(await x.b.run(`(() => { const b = document.getElementById('back').getBoundingClientRect(); return [...document.querySelectorAll('#ticks rect, #reading *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; }).map(e => e.id || 'tick'); })()`), [], 'screen ' + k); }
});
test('before Spotify is connected, the button starts it, and the setup page checks the Client ID', async () => {
  await x.b.key('3'); await x.b.key('3'); await x.b.sees('#title', 'Spotify is not connected'); await x.b.tap('#connect'); await x.b.sees('#note', 'Finish connecting Spotify on your computer.'); assert.deepEqual(x.connects, [undefined]);
  await x.b.key('Enter'); await until(async () => x.connects.length, 2);
  await x.b.goto(x.web.setupPage()); await x.b.sees('h1', 'Connect Spotify'); await x.b.sees('#redirect', new URL(x.web.page()).origin + '/spotify/callback'); await x.b.run("document.querySelector('img').decode()"); // the logo loads
  const submit = v => x.b.run(`(() => { const i = document.getElementById('id'); i.value = '${v}'; i.oninput(); const f = document.getElementById('form'); if (f.checkValidity()) f.requestSubmit(); return f.checkValidity(); })()`);
  assert.equal(await submit('not an id'), false); assert.equal(await submit('b'.repeat(32)), true); await x.b.sees('#problem', 'Spotify is opening in a new tab. Choose Agree there.'); assert.deepEqual(x.connects, [undefined, undefined, 'b'.repeat(32)]);
});
test('the setup page has its icon, and in every color scheme the logo made for that background', async () => {
  for (const name of Object.keys(THEMES)) {
    await x.controller.run({ do: 'setting', name: 'theme', value: name }); await x.b.goto('about:blank'); await x.b.goto(x.web.setupPage()); await until(() => x.b.run('document.documentElement.dataset.theme'), name); await x.b.sees('h1', 'Connect Spotify');
    const [logo, ground] = await x.b.run("(async () => { const i = document.querySelector('img'), c = document.createElement('canvas').getContext('2d'); await i.decode(); c.drawImage(i, 0, 0, 228, 54); return [[...c.getImageData(10, 10, 1, 1).data], getComputedStyle(document.body).backgroundColor.match(/\\d+/g).map(Number)].map(([r, g, b]) => (r + g + b) / 3); })()"); // a spot inside the logo's first stroke
    assert.ok(Math.abs(logo - ground) > 180, `${name}: ${logo.toFixed()} on ${ground.toFixed()}`);
  }
  assert.equal(await x.b.run("fetch(document.querySelector('link[rel=icon]').href).then(r => r.status + ' ' + r.headers.get('content-type'))"), '200 image/png');
});
test('the top bar is icons, each with a name for screen readers, and the fifth one becomes the mic in a call', async () => {
  const bar = () => x.b.run("[...document.querySelectorAll('nav button')].map(b => { const s = [...b.querySelectorAll('svg')].filter(e => e.getBoundingClientRect().width), r = s[0].getBoundingClientRect(), w = b.querySelector('span'), p = b.getBoundingClientRect(); return { name: w.textContent, icons: s.length, look: s[0].firstElementChild.getAttribute('href').slice(3), big: r.width >= 32, middle: Math.abs(r.x + r.width / 2 - p.x - p.width / 2) < 1, hidden: w.offsetWidth <= 1 }; })");
  const all = await bar(); assert.deepEqual(all.map(b => b.name), ['Sessions', 'Calls', 'Music', 'Desk', 'Settings']); assert.ok(all.every(b => b.icons === 1 && b.big && b.middle && b.hidden), JSON.stringify(all)); const fifth = async () => { const b = (await bar())[4]; return [b.name, b.look, b.icons].join(); }; assert.equal(await fifth(), 'Settings,gear,1');
  await x.set({ zoom: ZOOM }); await until(fifth, 'Mic live,mic,1'); await x.set({ zoom: { ...ZOOM, muted: true } }); await until(fifth, 'Mic muted,mute,1'); const color = c => x.b.run(`getComputedStyle(document.querySelector('${c}')).color`); assert.notEqual(await color('#corner'), await color('[data-tab=music]')); x.controller.state.pending = { mic: true }; x.controller.push(); await until(fifth, 'Unmuting,mic,1');
});
test('no screen tells you to press something', async () => { await x.show([session(1, 'waiting'), session(2, 'idle')]); for (const k of ['1', '2', '3', '3', '4', '4', '4', 'm']) { await x.b.key(k); assert.doesNotMatch(await x.b.run('document.body.innerText'), /\b(press|tap) /i, 'screen ' + k); } });
// Each visible button in a box: its hidden words, and which icon it shows.
const faces = box => x.b.run(`[...document.querySelectorAll('${box} button')].filter(b => b.offsetWidth && b.querySelector('svg')).map(b => { const r = b.querySelector('svg').getBoundingClientRect(); return [b.textContent, b.querySelector('use').getAttribute('href').slice(3), r.width >= 36 && b.querySelector('svg').getBBox().width > 100].join(); })`);
test('music buttons are icons that follow what is playing, with their words kept for screen readers', async () => {
  await x.b.key('3'); await until(async () => (await faces('#music .row')).join(' '), 'Previous,previous,true Play,play,true Next,next,true Mute,volume,true'); x.web.setMedia({ playing: true, title: 'Song', artist: 'Band', app: 'Player' }); await x.b.sees('#play', 'Pause'); await x.b.tap('#speaker'); await x.b.sees('#speaker', 'Muted');
  assert.deepEqual(await faces('#music .row'), ['Previous,previous,true', 'Pause,pause,true', 'Next,next,true', 'Muted,silent,true']);
});
test('the music sources are a note and the Spotify logo, in black or white only, and nothing on the screen links out', async () => {
  const logo = () => x.b.run("(() => { const l = document.getElementById('logo'), r = l.getBoundingClientRect(); return [getComputedStyle(l).fill, r.width >= 70, l.getBBox().width > 700].join(); })()"), side = v => x.b.tap(`[data-source=${v}]`);
  await x.b.key('3'); await until(() => x.b.run("[...document.querySelectorAll('#sources button')].map(b => b.textContent + ':' + !!b.querySelector('svg') + ':' + (b.querySelector('span').offsetWidth <= 1)).join()"), 'This computer:true:true,Spotify:true:true');
  for (const [theme, off, on] of [['violet', 'rgb(0, 0, 0)', 'rgb(255, 255, 255)'], ['violetdark', 'rgb(255, 255, 255)', 'rgb(0, 0, 0)']]) {
    await x.controller.run({ do: 'setting', name: 'theme', value: theme }); await x.controller.run({ do: 'setting', name: 'mode', value: theme === 'violet' ? 'light' : 'dark' }); await side('computer'); await until(logo, off + ',true,true'); await side('spotify'); await until(logo, on + ',true,true');
  }
  assert.equal(await x.b.run("document.querySelectorAll('a[href]').length"), 0);
});
test('every Desk page names its three pages with icons, with their words kept for screen readers', async () => {
  for (const page of ['light', 'camera', 'settings']) { await x.b.key('4'); await until(async () => (await faces(`#${page} .seg:first-child`)).join(' '), 'Lamp,lamp,true Webcam,video,true Settings,gear,true'); assert.equal(await x.b.run(`Math.max(...[...document.querySelectorAll('#${page} .seg:first-child span')].map(e => e.offsetWidth))`), 1); }
});
test('call buttons show an icon and one word that follow the call, and Leave asks once more in place', async () => {
  const labels = () => x.b.run("[...document.querySelectorAll('#incall .row button')].map(b => getComputedStyle(b, '::before').content.replace(/\"/g, '')).join()"), color = q => x.b.run(`getComputedStyle(document.querySelector('${q}')).color`);
  await x.set({ zoom: ZOOM }); await x.b.sees('#mic', 'Mic is live'); await x.settled(); assert.deepEqual(await faces('#incall'), ['Mic is live,mic,true', 'Stop camera,video,true', 'Raise hand,hand,true', 'Leave,leave,true']); assert.equal(await labels(), 'Camera,Hand,Leave'); assert.notEqual(await color('#leave'), await color('#cam'));
  await x.set({ zoom: { ...ZOOM, muted: true, camera: false } }); await x.b.sees('#mic', 'Muted'); assert.deepEqual((await faces('#incall')).slice(0, 2), ['Muted,mute,true', 'Start camera,novideo,true']); await x.b.tap('#leave'); await x.b.sees('#leave', 'Tap again to leave'); assert.equal(await labels(), 'Camera,Hand,Tap again'); assert.equal((await x.log('call')).length, 0);
});
test('a session with nothing to check is quieter than one to check', async () => { await x.show([session(1, 'finished'), session(2, 'idle')]); const color = n => x.b.run(`getComputedStyle(document.querySelector('#rows button:nth-child(${n}) b')).color`); await x.b.sees('#rows button:nth-child(2) b', 'Task 2'); assert.notEqual(await color(1), await color(2)); });
