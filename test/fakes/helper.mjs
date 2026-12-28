// Stands in for bin/helper: same line protocol, no real hardware or apps.
// Extra command for tests: test.set merges values, so a test can start a call or change something "on the Mac".
import readline from 'node:readline';
const fresh = () => ({
  output: { connected: true, name: 'Speakers', volume: 50, muted: false },
  litra: { connected: true, readable: true, on: false, brightness: 100, temperature: 4000 },
  camera: { connected: true, zoom: { value: 100, min: 100, max: 500 }, autofocus: { value: 1 }, autowhite: { value: 1 }, brightness: { value: 128, min: 0, max: 255 }, contrast: { value: 128, min: 0, max: 255 } },
  devices: { mics: [{ id: 'm1', name: 'Desk mic', current: true }, { id: 'm2', name: 'Laptop mic', current: false }], cameras: [{ id: 'c1', name: 'Desk camera', current: true }, { id: 'c2', name: 'Laptop camera', current: false }] },
  zoom: { running: false }, teams: { running: false }, trusted: true, mic: false, dark: true, meetings: { access: 'ok', found: true, events: [], alerts: [], stacked: false }, log: [], refuse: [],
});
let s = fresh();
const use = (list, id) => { for (const d of s.devices[list]) d.current = d.id === id; return true; };
const later = f => setTimeout(f, 250); // call apps take a moment to report a change
const FIELD = { mic: 'muted', cam: 'camera', hand: 'hand' };
const commands = {
  'test.set': q => { s = Object.assign(q.reset ? fresh() : s, q.values); return true; },
  'test.log': () => s.log,
  meetings: () => s.meetings,
  status: q => ({ output: s.output, dark: s.dark, ...(q.light && { litra: s.litra }) }),
  devices: () => s.devices, camera: () => s.camera,
  calls: () => ({ zoom: s.zoom, teams: s.teams, trusted: s.trusted, mic: s.mic }),
  volume: q => { s.output.volume = q.value; return true; }, mute: q => { s.output.muted = !!q.value; return true; }, media: () => true,
  'litra.power': q => { s.litra.on = !!q.value; return true; }, 'litra.brightness': q => { s.litra.brightness = q.value; return true; }, 'litra.temperature': q => { s.litra.temperature = q.value; return true; },
  'camera.set': q => { s.camera[q.name].value = q.value; return true; },
  'mic.use': q => use('mics', q.device), 'camera.use': q => use('cameras', q.device),
  call: q => { const app = s[q.app]; later(() => { if (q.what === 'leave') app.inCall = false; else app[FIELD[q.what]] = !app[FIELD[q.what]]; }); return true; },
};
const QUIET = ['meetings', 'status', 'devices', 'camera', 'calls', 'test.set', 'test.log'];
readline.createInterface({ input: process.stdin }).on('line', line => {
  const q = JSON.parse(line); if (!QUIET.includes(q.cmd)) { const { id, ...rest } = q; s.log.push(rest); }
  const result = s.refuse.includes(q.cmd) ? false : commands[q.cmd]?.(q);
  console.log(JSON.stringify({ id: q.id, ok: result !== undefined, result: result ?? null }));
});
