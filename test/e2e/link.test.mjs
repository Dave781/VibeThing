// The real link, server, and page. Chrome plays the Car Thing's browser, and the page can stop partway, as when USB stalls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser } from './browser.mjs';
import { createLink } from '../../lib/device.mjs';
import { createController } from '../../lib/controller.mjs';
import { createWeb } from '../../lib/web.mjs';

async function plugIn(t, cut) { // cut: how loading goes wrong, until usb.works
  const helper = { send: async () => null }, web = createWeb({ controller: createController({ hw: helper, calls: helper, openApp: async () => {} }) }), [answer] = web.server.listeners('request'); const usb = { works: !cut }; let loads = 0;
  web.server.removeAllListeners('request'); web.server.on('request', (q, r) => q.url.startsWith('/?') && ++loads && !usb.works ? cut(r) : answer(q, r));
  await web.listen(0); const browser = await openBrowser(); t.after(async () => { await browser.close(); await web.close(); });
  const link = createLink({ port: 1, devtoolsPort: browser.port, page: web.page(), adb: async () => 'CT1 device model:Car_Thing\n' });
  return { usb, link, loads: () => loads, runs: () => browser.sees('#what', 'All clear', 2000).then(() => true, () => false) };
}
for (const [what, cut] of [
  ['stopped loading partway', r => { r.writeHead(200, { 'content-type': 'text/html' }); r.write('<!doctype html><title>VibeThing</title><body><p>'); }],
  ['could not be loaded', r => r.destroy()],
]) test(`a page that ${what} is loaded again`, async t => {
  const { usb, link, loads, runs } = await plugIn(t, cut); await link.keep(); assert.equal(await runs(), false, 'stuck');
  usb.works = true; const before = loads(); await link.keep(); assert.equal(loads(), before, 'it may only be slow, so it gets one more look'); await link.keep(); assert.equal(await runs(), true);
});
test('a page that runs is left alone', async t => {
  const { link, loads, runs } = await plugIn(t); await link.keep(); assert.equal(await runs(), true); for (let i = 0; i < 4; i++) await link.keep(); assert.equal(loads(), 1);
});
