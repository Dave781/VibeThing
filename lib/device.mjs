// Keeps a USB-connected Car Thing showing the page, using adb and its browser's debugging port.
export const STANDBY = 'file:///usr/share/qt-superbird-app/webapp/index.html';
export const findSerial = list => list.split('\n').find(l => /\sdevice\s.*model:Car_Thing\b/.test(l))?.split(/\s+/)[0] ?? null;

// Sends one command to the device's browser, and gives its answer, or nothing if none comes.
async function ask(ws, id, method, params) {
  const reply = new Promise(ok => { ws.onmessage = m => { const x = JSON.parse(m.data); if (x.id === id) ok(x.result); }; setTimeout(ok, 3000).unref(); });
  ws.send(JSON.stringify({ id, method, params })); return reply;
}
async function navigate(port, choose) {
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) })).json();
  const tab = pages.find(p => p.type === 'page'); if (!tab) throw new Error('no page open on the device');
  const ws = new WebSocket(`ws://127.0.0.1:${port}/devtools/page/${tab.id}`);
  try {
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('device browser refused')); setTimeout(() => no(new Error('device browser timed out')), 4000).unref(); });
    const url = await choose(tab.url, async () => (await ask(ws, 1, 'Runtime.evaluate', { expression: "!!document.querySelector('section.on')", returnByValue: true }))?.result?.value); if (!url) return false; // the page shows a screen once it has heard from the controller
    await (url === tab.url ? ask(ws, 2, 'Page.reload') : ask(ws, 2, 'Page.navigate', { url })); // going to the address it is already at would load nothing
  } finally { ws.close(); }
  return true;
}

export function createLink({ adb, serial, port, devtoolsPort, page, log = () => {}, go = navigate }) {
  let connected = null, using = serial, stuck = false;
  const on = (...args) => adb(['-s', using, ...args]);
  // A page that runs reconnects by itself. One that USB cut off while loading never will, so if it does not run at two looks in a row, it is loaded again.
  async function look(url, runs) {
    if (url !== page) { stuck = false; return page; }
    const before = stuck; stuck = !await runs(); if (!before || !stuck) return null;
    stuck = false; return page;
  }
  return {
    async keep() {
      try {
        if (!serial) using = findSerial(await adb(['devices', '-l']));
        if (!using) throw new Error('not plugged in');
        await on('reverse', `tcp:${port}`, `tcp:${port}`); await on('forward', `tcp:${devtoolsPort}`, 'tcp:2222');
        if (await go(devtoolsPort, look)) log('Car Thing is showing the controller');
        connected = true;
      } catch (e) { if (connected !== false) log('Car Thing not reachable:', e.message.trim()); connected = false; }
      return connected;
    },
    async release() {
      if (!connected) return;
      await go(devtoolsPort, () => STANDBY); await on('reverse', '--remove', `tcp:${port}`); await on('forward', '--remove', `tcp:${devtoolsPort}`);
    },
  };
}
