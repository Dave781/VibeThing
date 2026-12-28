// DeskThing. Runs on the computer and shows its page on a Car Thing plugged in over USB.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createHelper } from './lib/helper.mjs';
import { createController } from './lib/controller.mjs';
import { createWeb } from './lib/web.mjs';
import { createLink } from './lib/device.mjs';
import { createSessionReader } from './lib/sessions.mjs';
import { createSpotify } from './lib/spotify.mjs';
import { createVault } from './lib/vault.mjs';
import platform from './lib/platform.mjs';

const here = p => path.join(import.meta.dirname, p), run = promisify(execFile), log = (...a) => console.log(new Date().toLocaleTimeString('en-US'), ...a);
const readJson = (f, bad) => { try { return JSON.parse(fs.readFileSync(here(f), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') bad(e); return {}; } };
const local = readJson('config.json', e => { log('config.json could not be read:', e.message); process.exit(1); }), saved = readJson('settings.json', () => log('settings.json could not be read, using the defaults'));
const config = { claude: 'claude', spotifyClientId: null, adb: process.env.ADB || 'adb', serial: null, port: 8790, devtoolsPort: 22222, ...local };

// Two helper processes, so a slow window search never delays the knob.
const helper = name => createHelper(platform.helper, [], { log: (...a) => log(name, ...a) });
const hw = helper('hardware'), calls = helper('calls');
const start = ([command, ...args]) => run(command, args, { windowsHide: true }), openUrl = url => start(platform.open(url)), win = process.platform === 'win32';
const sessions = createSessionReader({ claudeFolders: platform.claudeFolders, claudeApp: platform.claudeApp, codex: path.join(homedir(), '.codex'), DatabaseSync, log, claude: async () => JSON.parse((await run(config.claude, ['agents', '--json'], { timeout: 10000, maxBuffer: 1 << 24, windowsHide: true, shell: win })).stdout) });
const spotify = createSpotify({ clientId: config.spotifyClientId, redirect: `http://127.0.0.1:${config.port}/spotify/callback`, vault: createVault({ service: 'deskthing-spotify' }), onChange: () => controller.push() });
async function connectSpotify(clientId) { // no Client ID yet: show the setup page on the Mac. Otherwise go straight to Spotify's sign-in.
  if (clientId !== undefined && spotify.setClientId(clientId)) fs.writeFileSync(here('config.json'), JSON.stringify({ ...local, spotifyClientId: clientId }, null, 2) + '\n');
  await openUrl(spotify.state.configured ? spotify.signInUrl() : web.setupPage());
}
const controller = createController({ hw, calls, sessions, spotify, connectSpotify, saved, saveSettings: async s => fs.promises.writeFile(here('settings.json'), JSON.stringify(s, null, 2) + '\n'), openUrl, openApp: app => start(platform.openApp(app)) });
const web = createWeb({ controller, spotify, log });
await spotify.init();
let stopping = false, player;

function every(ms, job) {
  (async function loop() {
    if (stopping) return;
    try { await job(); } catch (e) { log(e.message); }
    setTimeout(loop, typeof ms === 'function' ? ms() : ms);
  })();
}
function watchMusic() {
  const [command, ...args] = platform.nowPlaying; player = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  readline.createInterface({ input: player.stdout }).on('line', l => { try { web.setMedia(JSON.parse(l)); } catch (e) { log('now playing:', e.message); } });
  player.on('exit', () => { if (!stopping) setTimeout(watchMusic, 3000); });
}

try { await web.listen(config.port); } catch (e) { log(e.code === 'EADDRINUSE' ? `Port ${config.port} is in use. Is the controller already running?` : e.message); process.exit(1); }
log('Controller running on port', config.port);
const link = createLink({ ...config, page: web.page(), log, adb: async args => (await run(config.adb, args, { timeout: 8000 })).stdout });
const whileWatched = job => () => controller.watching() ? job() : undefined;
every(1500, whileWatched(controller.poll.hardware));
every(3000, whileWatched(controller.poll.devices));
every(5000, whileWatched(controller.poll.sessions));
every(() => controller.screen() === 'music' ? 4000 : 20000, whileWatched(() => spotify.poll().catch(() => {}))); // failures show on the screen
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
if (win) process.stdin.on('end', stop).resume(); // Windows cannot ask a program to stop, so its app closes this pipe instead
