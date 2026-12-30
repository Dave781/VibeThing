// Drives an installed Chrome through its debugging port, so the tests need no packages.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const wait = ms => new Promise(r => setTimeout(r, ms));
const CODES = { Enter: 13, Escape: 27 };

export async function openBrowser() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'controller-e2e-')), portFile = path.join(profile, 'DevToolsActivePort');
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=800,480', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 100 && !(fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').includes('\n')); i++) await wait(100);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0], tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('Chrome did not start')); setTimeout(() => no(new Error('Chrome did not start in time')), 15000).unref(); });
  const waiting = new Map(), errors = []; let id = 0, closing = false;
  ws.onclose = () => { if (!closing) { console.error('Chrome quit during the tests'); process.exit(1); } }; // fail at once, rather than wait forever
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); waiting.get(m.id)?.(m); waiting.delete(m.id); };
  const send = (method, params = {}) => new Promise(ok => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const run = async expression => { const { result } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception.description); return result.result.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 480, deviceScaleFactor: 1, mobile: false }); await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const tapped = () => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 }); // input is handled in order, so once this is through, so is any tap Chrome made of the finger
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)}).textContent`);
  return {
    port, errors, run, text, screenshot: async () => Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64'), goto: url => send('Page.navigate', { url }),
    // waits for the text rather than sleeping a fixed time
    async sees(sel, want, ms = 4000) { let got; for (const end = Date.now() + ms; Date.now() < end; await wait(20)) { got = await text(sel).catch(() => undefined); if (got === want) return; } throw new Error(`${sel}: expected "${want}", still "${got}"`); },
    async tap(sel) {
      const [x, y, hit] = await run(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}),r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return [x,y,e.contains(document.elementFromPoint(x,y))]})()`);
      if (!hit) throw new Error(`${sel} is covered or off screen`);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    },
    // A finger drag. Up moves the list down, as on a phone.
    swipe: (sel, distance) => run(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`).then(([x, y]) => send('Input.synthesizeScrollGesture', { x, y: y - distance / 2, yDistance: distance, speed: 1600, preventFling: true, gestureSourceType: 'touch' })),
    // A real finger, one step at a time (Start, Move, End, or Cancel), so a test can look or change the page while it is down.
    async touch(step, ...points) { await send('Input.dispatchTouchEvent', { type: 'touch' + step, touchPoints: points.map(([x, y], id) => ({ x, y, id })) }); if (!points.length) await tapped(); },
    // A finger that stays in one place. Chrome calls this one a long press after half a second, which it never does with touch().
    async rest([x, y], duration) { await send('Input.synthesizeTapGesture', { x, y, duration, gestureSourceType: 'touch' }); await tapped(); },
    async key(key) { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: CODES[key] ?? key.toUpperCase().charCodeAt(0) }); },
    async hold(key, repeats) { const k = { key, windowsVirtualKeyCode: CODES[key] ?? key.toUpperCase().charCodeAt(0), ...(key === 'Enter' && { text: '\r' }) }; for (let i = 0; i <= repeats; i++) await send('Input.dispatchKeyEvent', { type: 'keyDown', autoRepeat: i > 0, ...k }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); },
    knob: steps => send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 400, y: 240, deltaX: Math.sign(steps) * 53, deltaY: 0 }),
    async close() { closing = true; const gone = new Promise(r => chrome.once('exit', r)); send('Browser.close'); await gone; ws.close(); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }, // no waiting for an answer, because Chrome can exit without giving one
  };
}
