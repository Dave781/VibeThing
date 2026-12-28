// Talks to a helper process that takes one JSON command per line and answers with one JSON line.
import { spawn } from 'node:child_process';
import readline from 'node:readline';

export function createHelper(command, args = [], { log = () => {}, timeout = 12000, restartDelay = 1000 } = {}) {
  let child, nextId = 0, stopped = false;
  const waiting = new Map();
  const settle = (id, result) => { const w = waiting.get(id); if (w) { clearTimeout(w.timer); waiting.delete(id); w.resolve(result); } };

  function start() {
    child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
    readline.createInterface({ input: child.stdout }).on('line', line => {
      try { const m = JSON.parse(line); settle(m.id, m.ok ? m.result : null); } catch { log('unreadable helper reply'); }
    });
    child.stdin.on('error', () => {});
    child.on('error', e => log('helper failed to start:', e.message));
    child.on('close', () => {
      for (const id of [...waiting.keys()]) settle(id, null);
      if (!stopped) setTimeout(() => { if (!stopped) start(); }, restartDelay);
    });
  }
  start();

  return {
    // Resolves to the result, or null if the helper fails, restarts, or takes too long.
    send: (cmd, extra = {}) => new Promise(resolve => {
      const id = ++nextId;
      waiting.set(id, { resolve, timer: setTimeout(() => settle(id, null), timeout) });
      child.stdin.write(JSON.stringify({ ...extra, id, cmd }) + '\n');
    }),
    stop() { stopped = true; child.kill(); },
  };
}
