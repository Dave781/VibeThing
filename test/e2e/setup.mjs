// The real page, server, controller, and helper protocol, in a real browser. Only the hardware is fake.
// Every test gets its own server and fresh fake hardware, so tests cannot affect each other.
import { before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHelper } from '../../lib/helper.mjs';
import { createController } from '../../lib/controller.mjs';
import { createWeb } from '../../lib/web.mjs';
import { openBrowser } from './browser.mjs';

export const ZOOM = { running: true, inCall: true, muted: false, camera: true, hand: false };
export function useController() {
  const x = { opened: [] }; let timer;
  before(async () => { x.mac = createHelper(process.execPath, [path.join(import.meta.dirname, '../fakes/helper.mjs')]); x.b = await openBrowser(); });
  after(async () => { await x.b?.close(); x.mac?.stop(); });
  beforeEach(async () => {
    await x.mac.send('test.set', { reset: true, values: {} }); x.opened.length = 0;
    x.controller = createController({ hw: x.mac, calls: x.mac, openApp: async a => x.opened.push(a) }); x.web = createWeb({ controller: x.controller });
    await x.web.listen(0); await x.refresh(); timer = setInterval(() => x.controller.poll.calls(), 200);
    await x.b.goto(x.web.page()); await x.b.sees('#value', '50'); x.b.errors.length = 0;
  });
  afterEach(async () => { clearInterval(timer); const errors = [...x.b.errors]; await x.b.goto('about:blank'); await x.web.close(); assert.deepEqual(errors, [], 'no errors on the page'); });
  x.refresh = async () => { await x.controller.poll.hardware(); await x.controller.poll.devices(); await x.controller.poll.calls(1); };
  x.set = async values => { await x.mac.send('test.set', { values }); await x.refresh(); };
  x.log = async cmd => (await x.mac.send('test.log')).filter(e => e.cmd === cmd);
  return x;
}
