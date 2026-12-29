// The Mac app, built for real and run with a stand-in server in a temporary folder.
// It never touches the Car Thing, calls, login settings, or /Applications, and never asks for a permission. Its icon shows in the menu bar for a few seconds.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'controller-app-'))), folder = path.join(dir, `a folder & "more"`), app = path.join(dir, 'Test Controller.app'), asking = path.join(dir, 'Asking.app'), tools = path.join(dir, 'tools');
const source = file => path.join(import.meta.dirname, '../../app', file);
const running = new Set(), alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const SERVER = `import { execFileSync } from 'node:child_process';
const find = tool => { try { return execFileSync(tool, ['--version'], { encoding: 'utf8' }).trim(); } catch { return 'missing'; } };
process.on('SIGUSR2', () => { console.error('something broke'); process.exit(1); });
process.on('SIGTERM', () => { if (!process.env.STUBBORN) setTimeout(() => { console.log('handed back'); process.exit(0); }, 300); });
console.log('up ' + JSON.stringify({ pid: process.pid, cwd: process.cwd(), claude: find('claude'), node: find('node') })); setInterval(() => {}, 1000);`;
// The app again, with stand-ins for everything that shows a prompt or changes the Mac's settings. Each one says so in the log, and is refused.
const STAND_INS = `#import <Cocoa/Cocoa.h>
#import <EventKit/EventKit.h>
#import <ServiceManagement/ServiceManagement.h>
@interface NSObject (App) - (void)say:(NSString *)line; @end
static BOOL asked(NSString *what) { [(id)NSApp.delegate say:[@"asked for " stringByAppendingString:what]]; return NO; }
@interface Login : NSObject @end
@implementation Login
+ (id)mainAppService { // the menu bar icon is up by now, so this also says how it looks
  NSImage *i = [[(id)NSApp.delegate valueForKey:@"item"] button].image; [(id)NSApp.delegate say:[NSString stringWithFormat:@"menu bar icon %gx%g template %d", i.size.width, i.size.height, i.isTemplate]]; return [self new]; }
- (BOOL)registerAndReturnError:(NSError **)e { *e = [NSError errorWithDomain:@"refused" code:1 userInfo:nil]; return asked(@"start at login"); }
@end
@interface Calendars : NSObject @end
@implementation Calendars
- (void)requestFullAccessToEventsWithCompletion:(void (^)(BOOL, NSError *))done { done(asked(@"Calendars"), nil); }
@end
#define SMAppService Login
#define EKEventStore Calendars
#define AXIsProcessTrustedWithOptions(...) asked(@"Accessibility")`;

before(() => {
  fs.mkdirSync(folder); fs.writeFileSync(path.join(folder, 'server.mjs'), SERVER);
  fs.mkdirSync(tools); fs.writeFileSync(path.join(tools, 'claude'), '#!/bin/sh\necho stand-in claude\n', { mode: 0o755 });
  execFileSync(source('build.sh'), [folder, app], { env: { ...process.env, PATH: `${tools}:${process.env.PATH}` } });
  fs.cpSync(app, asking, { recursive: true }); fs.writeFileSync(path.join(dir, 'stand-ins.h'), STAND_INS);
  execFileSync('clang', ['-fobjc-arc', '-include', path.join(dir, 'stand-ins.h'), '-framework', 'Cocoa', source('main.m'), '-o', path.join(asking, 'Contents/MacOS/controller')]); // the real ones are not even linked
});
after(() => { for (const pid of running) if (alive(pid)) process.kill(pid, 'SIGKILL'); fs.rmSync(dir, { recursive: true, force: true }); });

function launch(name, { env = {}, oldLog, from = app, args = [] } = {}) { // with the bare PATH that apps get at login, and its own home folder
  const home = path.join(dir, name), log = path.join(home, 'Library/Logs/Test Controller.log'); fs.mkdirSync(path.dirname(log), { recursive: true }); if (oldLog) fs.writeFileSync(log, oldLog);
  const child = spawn(path.join(from, 'Contents/MacOS/controller'), args, { env: { CFFIXED_USER_HOME: home, HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', ...env }, stdio: 'ignore' }); running.add(child.pid);
  const read = () => fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '', exit = new Promise(ok => child.once('exit', ok));
  const servers = () => [...read().matchAll(/^up (.*)$/gm)].map(m => JSON.parse(m[1])).map(s => { running.add(s.pid); return s; });
  const started = async n => { for (const end = Date.now() + 10000; Date.now() < end; await new Promise(r => setTimeout(r, 50))) if (servers().length >= n) return servers()[n - 1]; throw new Error(`server ${n} never started. Log: ${read()}`); };
  const gone = async () => { const code = await exit; for (const s of servers()) assert.equal(alive(s.pid), false, 'no controller is left running'); return code; };
  return { read, started, quit: () => { child.kill('SIGTERM'); return gone(); },
    quitFromMenu: () => { execFileSync('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${child.pid}).terminate`]); return gone(); } }; // by process id, so never the installed app
}

// The installer, with a temporary folder in place of /Applications and stand-ins for everything it runs. old: the ID of an app that is already there.
function install(name, { old, locked } = {}) {
  const root = path.join(dir, name), apps = path.join(root, 'Applications'), there = path.join(apps, 'VibeThing.app'), did = path.join(root, 'did'), at = file => path.join(root, file);
  const script = (file, lines) => { fs.mkdirSync(path.dirname(at(file)), { recursive: true }); fs.writeFileSync(at(file), '#!/bin/sh\n' + lines, { mode: 0o755 }); };
  const bundle = (file, id) => { fs.mkdirSync(path.join(file, 'Contents'), { recursive: true }); fs.writeFileSync(path.join(file, 'Contents/Info.plist'), `<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${id}</string></dict></plist>`); };
  script('app/install.sh', fs.readFileSync(source('install.sh'), 'utf8').replaceAll('/Applications', apps)); script('build.sh', 'echo build >> did'); script('app/build.sh', 'mkdir -p "$2"; echo new > "$2/new"');
  for (const tool of ['open', 'pkill', 'pgrep']) script(`tools/${tool}`, `echo ${tool} "$@" >> did; [ ${tool} != pgrep ]`);
  fs.mkdirSync(apps); if (old) bundle(there, old); if (locked) fs.chmodSync(apps, 0o555);
  const { status, stderr } = spawnSync(at('app/install.sh'), { env: { HOME: root, PATH: `${at('tools')}:/usr/bin:/bin` }, encoding: 'utf8' }); fs.chmodSync(apps, 0o755);
  return { status, stderr, there, did: fs.existsSync(did) ? fs.readFileSync(did, 'utf8').trim().split('\n') : [], files: fs.existsSync(there) ? fs.readdirSync(there) : [] };
}

describe('the Mac app', { concurrency: true }, () => {
  test('starts the controller from its own folder, whatever the folder is called', async () => { const a = launch('start'); assert.equal((await a.started(1)).cwd, folder); await a.quit(); });
  test('starts the controller again after every crash, and keeps the error in the log', async () => {
    const a = launch('crash'); process.kill((await a.started(1)).pid, 'SIGUSR2'); process.kill((await a.started(2)).pid, 'SIGKILL'); assert.ok(alive((await a.started(3)).pid)); assert.match(a.read(), /^something broke$/m); await a.quit();
  });
  test('quitting lets the controller hand the Car Thing back, then leaves nothing running', async () => { const a = launch('quit'); await a.started(1); assert.equal(await a.quitFromMenu(), 0); assert.match(a.read(), /^handed back$/m); });
  test('quitting ends a controller that will not stop', async () => { const a = launch('stubborn', { env: { STUBBORN: '1' } }); await a.started(1); assert.equal(await a.quit(), 0); });
  test('finds Claude and Node with the bare PATH an app gets at login', async () => { const a = launch('path'), s = await a.started(1); assert.equal(s.claude, 'stand-in claude'); assert.equal(s.node, process.version); await a.quit(); });
  test('asks for nothing when opened normally', async () => { const a = launch('plain', { from: asking }); await a.started(1); assert.doesNotMatch(a.read(), /asked for/); await a.quit(); });
  test('asks for start at login, Accessibility, and Calendars when the installer opens it, and works without them', async () => {
    const a = launch('asking', { from: asking, args: ['--start-at-login'] }); await a.started(1); assert.deepEqual(a.read().match(/(?<=^asked for ).*$/gm), ['start at login', 'Accessibility', 'Calendars']); assert.match(a.read(), /^Cannot read calendars$/m); await a.quit();
  });
  test('has its icon in the menu bar and in Finder, and says why it reads calendars', async () => {
    const a = launch('icon', { from: asking, args: ['--start-at-login'] }); await a.started(1); assert.match(a.read(), /^menu bar icon 18x18 template 1$/m, 'a template image takes the color of the menu bar'); await a.quit();
    const info = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', path.join(app, 'Contents/Info.plist')])), icons = path.join(dir, 'icons.iconset');
    assert.equal(info.NSCalendarsFullAccessUsageDescription, 'VibeThing shows your upcoming meetings on the Car Thing.');
    assert.equal(info.CFBundleIdentifier, 'local.vibething', 'the installer knows its own app by this');
    execFileSync('iconutil', ['-c', 'iconset', '-o', icons, path.join(app, 'Contents/Resources', `${info.CFBundleIconFile}.icns`)]);
    assert.deepEqual(fs.readdirSync(icons).sort(), ['128x128', '128x128@2x', '256x256', '256x256@2x', '512x512', '512x512@2x'].map(s => `icon_${s}.png`), 'a smaller one would get a gray plate');
  });
  test('the installer quits the old copy, replaces it in Applications, and opens the new one to start at login', () => {
    const i = install('replace', { old: 'local.vibething' }), run = `${i.there}/Contents/MacOS/controller`; assert.equal(i.status, 0, i.stderr); assert.deepEqual(i.files, ['new']);
    assert.deepEqual(i.did, ['build', `pkill -f ${run}`, `pgrep -f ${run}`, `open ${i.there} --args --start-at-login`]);
  });
  test('the installer changes nothing if it cannot write to Applications, or a different app has the name', () => {
    for (const [name, now] of [['locked', { old: 'local.vibething', locked: true }], ['taken', { old: 'com.example.other' }]]) { const i = install(name, now); assert.equal(i.status, 1); assert.match(i.stderr, /Applications.*Nothing was changed/); assert.deepEqual(i.did, []); assert.deepEqual(i.files, ['Contents']); }
  });
  test('the now playing helper stops when the controller dies', async () => {
    const script = path.join(import.meta.dirname, '../../native/nowplaying.js'), parent = spawn(process.execPath, ['-e', `console.log(require('child_process').spawn('osascript', ['-l', 'JavaScript', ${JSON.stringify(script)}], { stdio: ['ignore', 'pipe', 'ignore'] }).pid); setInterval(() => {}, 1000)`]);
    const pid = Number(await new Promise(ok => parent.stdout.once('data', ok))); running.add(pid); await new Promise(ok => setTimeout(ok, 1000)); assert.ok(alive(pid)); parent.kill('SIGKILL');
    for (const end = Date.now() + 5000; alive(pid) && Date.now() < end;) await new Promise(ok => setTimeout(ok, 50)); assert.equal(alive(pid), false);
  });
  test('starts a new log each time', async () => { const a = launch('log', { oldLog: 'from last time\n' }); await a.started(1); assert.doesNotMatch(a.read(), /from last time/); await a.quit(); });
});
