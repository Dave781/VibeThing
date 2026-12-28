// Car Thing controller. Runs on the Mac and shows its page on a Car Thing plugged in over USB.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHelper } from './lib/helper.mjs';
import { createController } from './lib/controller.mjs';
import { createWeb } from './lib/web.mjs';
import { createLink } from './lib/device.mjs';

const here = p => path.join(import.meta.dirname, p), run = promisify(execFile), log = (...a) => console.log(new Date().toLocaleTimeString('en-US'), ...a);
const local = fs.existsSync(here('config.json')) ? JSON.parse(fs.readFileSync(here('config.json'))) : {};
const config = { adb: process.env.ADB || 'adb', serial: null, port: 8790, devtoolsPort: 22222, ...local };

// Two helper processes, so a slow window search never delays the knob.
const helper = name => createHelper(here('bin/helper'), [], { log: (...a) => log(name, ...a) });
const hw = helper('hardware'), calls = helper('calls');
const controller = createController({ hw, calls, openApp: bundle => run('open', ['-b', bundle]) });
const web = createWeb({ controller, log });
let stopping = false, player;

function every(ms, job) {
  (async function loop() {
    if (stopping) return;
    try { await job(); } catch (e) { log(e.message); }
    setTimeout(loop, typeof ms === 'function' ? ms() : ms);
  })();
}
function watchMusic() {
  player = spawn('osascript', ['-l', 'JavaScript', here('native/nowplaying.js')], { stdio: ['ignore', 'pipe', 'ignore'] });
  readline.createInterface({ input: player.stdout }).on('line', l => { try { web.setMedia(JSON.parse(l)); } catch (e) { log('now playing:', e.message); } });
  player.on('exit', () => { if (!stopping) setTimeout(watchMusic, 3000); });
}

try { await web.listen(config.port); } catch (e) { log(e.code === 'EADDRINUSE' ? `Port ${config.port} is in use. Is the controller already running?` : e.message); process.exit(1); }
log('Controller running on port', config.port);
const link = createLink({ ...config, page: web.page(), log, adb: async args => (await run(config.adb, args, { timeout: 8000 })).stdout });
const whileWatched = job => () => controller.watching() ? job() : undefined;
every(1500, whileWatched(controller.poll.hardware));
every(3000, whileWatched(controller.poll.devices));
every(4000, whileWatched(controller.poll.webcam));
every(() => controller.activeCall() ? 500 : 1500, whileWatched(() => controller.poll.calls()));
every(4000, link.keep);
watchMusic();

async function stop() {
  if (stopping) return; stopping = true; log('Stopping');
  try { await link.release(); } catch (e) { log(e.message); }
  hw.stop(); calls.stop(); player.kill(); process.exit(0);
}
process.on('SIGINT', stop); process.on('SIGTERM', stop);
