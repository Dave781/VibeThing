// The real page, server, controller, and helper protocol, in a real browser. Only the hardware is fake.
// Every test gets its own server and fresh fake hardware, so tests cannot affect each other.
import { before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHelper } from '../../lib/helper.mjs';
import { createController } from '../../lib/controller.mjs';
import { createWeb } from '../../lib/web.mjs';
import { createSpotify } from '../../lib/spotify.mjs';
import { fakeSpotify, fakeVault } from '../fakes/spotify.mjs';
import { openBrowser } from './browser.mjs';

export const ZOOM = { running: true, inCall: true, muted: false, camera: true, hand: false };
// start: which top buttons to press first. spotify: true begins signed in.
export function useController({ start = '1', spotify = false } = {}) {
  const x = { opened: [], urls: [], list: [], seen: [], connects: [], sent: [], saved: {} }; let timer;
  const review = s => !x.seen.includes(s.id) ? s : s.status === 'waiting' ? { ...s, reviewed: true } : s.status === 'finished' ? { ...s, status: 'idle', reason: 'Reviewed' } : s; // looking at one keeps it in the list
  before(async () => { x.mac = createHelper(process.execPath, [path.join(import.meta.dirname, '../fakes/helper.mjs')]); x.b = await openBrowser(); });
  after(async () => { await x.b?.close(); x.mac?.stop(); });
  beforeEach(async () => {
    await x.mac.send('test.set', { reset: true, values: {} }); for (const k of ['opened', 'urls', 'seen', 'connects', 'sent']) x[k].length = 0; x.list = []; x.saved = {};
    x.api = fakeSpotify(); x.spotify = createSpotify({ clientId: spotify ? 'a'.repeat(32) : null, redirect: 'http://127.0.0.1/spotify/callback', vault: fakeVault(spotify ? 'refresh0' : null), fetch: x.api.fetch, onChange: () => x.controller?.push() }); await x.spotify.init();
    const sessions = { read: async () => x.list.map(review), markSeen: id => x.seen.push(id), setFront() {} };
    x.controller = createController({ hw: x.mac, calls: x.mac, meetings: x.mac, sessions, spotify: x.spotify, connectSpotify: async id => x.connects.push(id), saveSettings: async s => { x.saved = { ...s }; }, openApp: async a => x.opened.push(a), openUrl: async u => x.urls.push(u) });
    const { run } = x.controller; x.controller.run = q => { x.sent.push(q); return run(q); }; // everything the page asks for
    x.web = createWeb({ controller: x.controller, spotify: x.spotify, fetch: x.api.fetch }); if (spotify) await x.spotify.poll();
    await x.web.listen(0); await x.refresh(); timer = setInterval(() => x.controller.poll.calls(), 200);
    await x.b.goto(x.web.page()); await x.b.sees('#what', 'All clear'); await x.b.run("document.fonts.load('26px Din').then(() => 0)"); x.b.errors.length = 0; // words are measured in the page's own font
    if (start !== '1') for (const k of start) await x.b.key(k);
  });
  afterEach(async () => { clearInterval(timer); const errors = [...x.b.errors]; await x.b.goto('about:blank'); await x.web.close(); assert.deepEqual(errors, [], 'no errors on the page'); });
  x.refresh = async () => { await x.controller.poll.hardware(); await x.controller.poll.devices(); await x.controller.poll.calls(1); };
  x.set = async values => { await x.mac.send('test.set', { values }); await x.refresh(); };
  x.later = ms => x.b.run(`(() => { const n = Date.now; Date.now = () => n() + ${ms}; })()`); // moves the page's clock, so tests need not wait
  x.settled = () => x.later(1050); // past the second in which call buttons ignore presses
  x.meet = m => { x.controller.state.meeting = m; x.controller.push(); };
  x.show = async list => { x.list = list; await x.controller.poll.sessions(); };
  x.log = async cmd => (await x.mac.send('test.log')).filter(e => e.cmd === cmd);
  return x;
}
