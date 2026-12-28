// The Mac app, built for real and run with a stand-in server in a temporary folder.
// It never touches the Car Thing, calls, or login settings. Its icon shows in the menu bar for a few seconds.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'controller-app-'))), folder = path.join(dir, `a folder & "more"`), app = path.join(dir, 'Test Controller.app'), tools = path.join(dir, 'tools');
const running = new Set(), alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const SERVER = `import { execFileSync } from 'node:child_process';
const find = tool => { try { return execFileSync(tool, ['--version'], { encoding: 'utf8' }).trim(); } catch { return 'missing'; } };
process.on('SIGUSR2', () => { console.error('something broke'); process.exit(1); });
process.on('SIGTERM', () => { if (!process.env.STUBBORN) setTimeout(() => { console.log('handed back'); process.exit(0); }, 300); });
console.log('up ' + JSON.stringify({ pid: process.pid, cwd: process.cwd(), claude: find('claude'), node: find('node') })); setInterval(() => {}, 1000);`;

before(() => {
  fs.mkdirSync(folder); fs.writeFileSync(path.join(folder, 'server.mjs'), SERVER);
  fs.mkdirSync(tools); fs.writeFileSync(path.join(tools, 'claude'), '#!/bin/sh\necho stand-in claude\n', { mode: 0o755 });
  execFileSync(path.join(import.meta.dirname, '../../app/build.sh'), [folder, app], { env: { ...process.env, PATH: `${tools}:${process.env.PATH}` } });
});
after(() => { for (const pid of running) if (alive(pid)) process.kill(pid, 'SIGKILL'); fs.rmSync(dir, { recursive: true, force: true }); });

function launch(name, { env = {}, oldLog } = {}) { // with the bare PATH that apps get at login, and its own home folder
  const home = path.join(dir, name), log = path.join(home, 'Library/Logs/Test Controller.log'); fs.mkdirSync(path.dirname(log), { recursive: true }); if (oldLog) fs.writeFileSync(log, oldLog);
  const child = spawn(path.join(app, 'Contents/MacOS/controller'), { env: { CFFIXED_USER_HOME: home, HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', ...env }, stdio: 'ignore' }); running.add(child.pid);
  const read = () => fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '', exit = new Promise(ok => child.once('exit', ok));
  const servers = () => [...read().matchAll(/^up (.*)$/gm)].map(m => JSON.parse(m[1])).map(s => { running.add(s.pid); return s; });
  const started = async n => { for (const end = Date.now() + 10000; Date.now() < end; await new Promise(r => setTimeout(r, 50))) if (servers().length >= n) return servers()[n - 1]; throw new Error(`server ${n} never started. Log: ${read()}`); };
  const gone = async () => { const code = await exit; for (const s of servers()) assert.equal(alive(s.pid), false, 'no controller is left running'); return code; };
  return { read, started, quit: () => { child.kill('SIGTERM'); return gone(); },
    quitFromMenu: () => { execFileSync('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${child.pid}).terminate`]); return gone(); } }; // by process id, so never the installed app
}

describe('the Mac app', { concurrency: true }, () => {
  test('starts the controller from its own folder, whatever the folder is called', async () => { const a = launch('start'); assert.equal((await a.started(1)).cwd, folder); await a.quit(); });
  test('starts the controller again after every crash, and keeps the error in the log', async () => {
    const a = launch('crash'); process.kill((await a.started(1)).pid, 'SIGUSR2'); process.kill((await a.started(2)).pid, 'SIGKILL'); assert.ok(alive((await a.started(3)).pid)); assert.match(a.read(), /^something broke$/m); await a.quit();
  });
  test('quitting lets the controller hand the Car Thing back, then leaves nothing running', async () => { const a = launch('quit'); await a.started(1); assert.equal(await a.quitFromMenu(), 0); assert.match(a.read(), /^handed back$/m); });
  test('quitting ends a controller that will not stop', async () => { const a = launch('stubborn', { env: { STUBBORN: '1' } }); await a.started(1); assert.equal(await a.quit(), 0); });
  test('finds Claude and Node with the bare PATH an app gets at login', async () => { const a = launch('path'), s = await a.started(1); assert.equal(s.claude, 'stand-in claude'); assert.equal(s.node, process.version); await a.quit(); });
  test('leaves start at login alone when opened normally', async () => { const a = launch('login'); await a.started(1); assert.doesNotMatch(a.read(), /start(s)? at login/i); await a.quit(); assert.match(fs.readFileSync(path.join(import.meta.dirname, '../../app/install.sh'), 'utf8'), /^open "\$APP" --args --start-at-login$/m, 'the installer is what turns it on'); });
  test('the now playing helper stops when the controller dies', async () => {
    const script = path.join(import.meta.dirname, '../../native/nowplaying.js'), parent = spawn(process.execPath, ['-e', `console.log(require('child_process').spawn('osascript', ['-l', 'JavaScript', ${JSON.stringify(script)}], { stdio: ['ignore', 'pipe', 'ignore'] }).pid); setInterval(() => {}, 1000)`]);
    const pid = Number(await new Promise(ok => parent.stdout.once('data', ok))); running.add(pid); await new Promise(ok => setTimeout(ok, 1000)); assert.ok(alive(pid)); parent.kill('SIGKILL');
    for (const end = Date.now() + 5000; alive(pid) && Date.now() < end;) await new Promise(ok => setTimeout(ok, 50)); assert.equal(alive(pid), false);
  });
  test('starts a new log each time', async () => { const a = launch('log', { oldLog: 'from last time\n' }); await a.started(1); assert.doesNotMatch(a.read(), /from last time/); await a.quit(); });
});
