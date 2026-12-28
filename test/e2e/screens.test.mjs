// Volume, music, light, webcam, and layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useController, ZOOM } from './setup.mjs';
const x = useController();

test('the knob changes the volume', async () => { await x.b.key('2'); await x.b.sees('#value', '50'); await x.b.knob(1); await x.b.sees('#value', '52'); await x.b.knob(-1); await x.b.sees('#value', '50'); assert.deepEqual((await x.log('volume')).map(x => x.value), [52, 50]); });
test('music shows the track and sends the right keys', async () => {
  await x.b.key('3'); await x.b.sees('#title', 'Nothing playing'); x.web.setMedia({ playing: true, title: 'Song <b>', artist: 'Band', app: 'Player' }); await x.b.sees('#title', 'Song <b>'); await x.b.sees('#artist', 'Band'); await x.b.sees('#source', 'Player'); await x.b.sees('#play', 'Pause');
  await x.b.tap('[data-media=next]'); await x.b.tap('[data-media=previous]'); await x.b.key('Enter'); await x.b.tap('#speaker'); await x.b.sees('#speaker', 'Muted'); assert.deepEqual((await x.log('media')).map(x => x.value), [17, 18, 16]);
});
test('the light turns on and dims', async () => { await x.b.key('4'); await x.b.sees('#value', '35'); await x.b.key('Enter'); await x.b.sees('#lamp', 'Light is on'); await x.b.knob(-1); await x.b.sees('#value', '31'); assert.equal((await x.log('litra.brightness')).at(-1).value, 92); });
test('Desk switches to the webcam, which zooms and resets', async () => { await x.b.key('4'); await x.b.sees('#what', 'Brightness'); await x.b.key('4'); await x.b.sees('#value', '1.0x'); await x.b.knob(1); await x.b.sees('#value', '1.1x'); await x.b.key('Enter'); await x.b.sees('#value', '1.0x'); await x.b.tap('#autofocus'); await x.b.sees('#autofocus', 'Autofocus is off'); });
test('no text is cut off or off screen', async () => {
  // Height only counts where the element hides its overflow. The large number's font is simply taller than its line.
  const cut = `[...document.querySelectorAll('section.on button, section.on label, section.on h1, section.on p, nav button, #back, #reading *')].filter(e => {
    const r = e.getBoundingClientRect(), c = getComputedStyle(e); if (!r.width) return false;
    return e.scrollWidth > e.clientWidth + 1 && c.display !== 'inline' || (e.tagName === 'BUTTON' || c.overflow === 'hidden') && e.scrollHeight > e.clientHeight + 3 || r.left < 0 || r.right > 800 || r.bottom > 480;
  }).map(e => e.id || e.textContent)`;
  const clean = async name => assert.deepEqual(await x.b.run(cut), [], name);
  for (const k of ['1', '2', '3', 'm']) { await x.b.key(k); await clean('empty screen ' + k); }
  await x.show([{ id: 's', app: 'Claude', title: 'T', status: 'waiting', reason: 'Needs permission', ago: '3 min ago', at: 1, url: 'u', earlier: [] }]); await x.b.key('1'); await x.b.sees('#value', '1'); await clean('sessions');
  await x.set({ zoom: ZOOM }); for (const k of ['2', '3', '4', '4', '4']) { await x.b.key(k); await clean('screen ' + k); }
  await x.b.key('2'); await x.b.tap('[data-pick=camera]'); await clean('picker');
});
test('the Back button never touches the dial or its words', async () => {
  await x.set({ zoom: ZOOM });
  for (const k of ['2', '3', '4', '4', '4']) { await x.b.key(k); assert.deepEqual(await x.b.run(`(() => { const b = document.getElementById('back').getBoundingClientRect(); return [...document.querySelectorAll('#ticks line, #reading *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; }).map(e => e.id || 'tick'); })()`), [], 'screen ' + k); }
});
test('before Spotify is connected, the button starts it, and the setup page checks the Client ID', async () => {
  await x.b.key('3'); await x.b.tap('#connect'); await x.b.sees('#note', 'Finish connecting Spotify on your computer.'); assert.deepEqual(x.connects, [undefined]);
  await x.b.goto(x.web.setupPage()); await x.b.sees('h1', 'Connect Spotify'); await x.b.sees('#redirect', new URL(x.web.page()).origin + '/spotify/callback');
  const submit = v => x.b.run(`(() => { const i = document.getElementById('id'); i.value = '${v}'; i.oninput(); const f = document.getElementById('form'); if (f.checkValidity()) f.requestSubmit(); return f.checkValidity(); })()`);
  assert.equal(await submit('not an id'), false); assert.equal(await submit('b'.repeat(32)), true); await x.b.sees('#problem', 'Spotify is opening in a new tab. Choose Agree there.'); assert.deepEqual(x.connects, [undefined, 'b'.repeat(32)]);
});
