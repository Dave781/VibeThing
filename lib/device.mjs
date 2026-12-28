// Keeps a USB-connected Car Thing showing the page, using adb and its browser's debugging port.
export const STANDBY = 'file:///usr/share/qt-superbird-app/webapp/index.html';
export const findSerial = list => list.split('\n').find(l => /\sdevice\s.*model:Car_Thing\b/.test(l))?.split(/\s+/)[0] ?? null;

async function navigate(port, choose) {
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) })).json();
  const tab = pages.find(p => p.type === 'page'); if (!tab) throw new Error('no page open on the device');
  const url = choose(tab.url); if (!url) return false;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/devtools/page/${tab.id}`);
  try {
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('device browser refused')); setTimeout(() => no(new Error('device browser timed out')), 4000).unref(); });
    await new Promise(ok => { ws.onmessage = ok; ws.send(JSON.stringify({ id: 1, method: 'Page.navigate', params: { url } })); setTimeout(ok, 3000).unref(); });
  } finally { ws.close(); }
  return true;
}

export function createLink({ adb, serial, port, devtoolsPort, page, log = () => {}, go = navigate }) {
  let connected = null, using = serial;
  const on = (...args) => adb(['-s', using, ...args]);
  return {
    async keep() {
      try {
        if (!serial) using = findSerial(await adb(['devices', '-l']));
        if (!using) throw new Error('not plugged in');
        await on('reverse', `tcp:${port}`, `tcp:${port}`); await on('forward', `tcp:${devtoolsPort}`, 'tcp:2222');
        if (await go(devtoolsPort, url => url === page ? null : page)) log('Car Thing is showing the controller');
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
