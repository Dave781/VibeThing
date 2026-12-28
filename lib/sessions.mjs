// Finds Claude and Codex sessions that are waiting for you, just finished, or working.
// Read-only. Claude's live status comes from `claude agents --json`; titles and "last looked at" times come from the
// desktop app's records. Codex comes from its thread database, its unread list, and the end of each session file.
import fs from 'node:fs';
import path from 'node:path';

const DAY = 864e5, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, DESKTOP_ID = /^local_[A-Za-z0-9-]{1,64}$/;
const WAITING_FOR = { 'permission prompt': 'Needs permission', 'sandbox request': 'Needs permission', 'worker request': 'Needs permission', 'input needed': 'Asked a question', 'dialog open': 'Has a question open' };
const ORDER = { waiting: 0, finished: 1, working: 2 };
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 140) || 'Untitled session';

export function claudeSessions({ live, records, now, seen = {}, window = DAY }) {
  const byId = new Map(live.map(l => [l.sessionId, l])), out = [];
  const status = l => l?.status === 'waiting' || l?.state === 'blocked' ? 'waiting' : l?.status === 'busy' || l?.state === 'working' ? 'working' : null;
  for (const r of records) {
    const l = byId.get(r.cliSessionId); byId.delete(r.cliSessionId); if (r.isArchived || !DESKTOP_ID.test(r.sessionId)) continue;
    const ended = r.lastTurnEdgeAt ?? 0, looked = Math.max(r.lastFocusedAt ?? 0, seen['claude:' + r.sessionId] ?? 0);
    const s = status(l) ?? (ended > looked && now - ended < window ? 'finished' : null); if (!s) continue;
    if (s === 'waiting' && now - (r.lastActivityAt ?? 0) > 7 * DAY) continue; // abandoned long ago
    out.push({ id: 'claude:' + r.sessionId, app: 'Claude', title: clean(r.title), status: s, reason: s === 'waiting' ? WAITING_FOR[l.waitingFor] ?? 'Waiting for you' : s === 'finished' ? 'Finished' : 'Working',
      at: s === 'finished' ? ended : r.lastActivityAt ?? ended, looked, url: `claude://claude.ai/epitaxy/${r.sessionId}` });
  }
  for (const l of byId.values()) { // running in a terminal, with no desktop record
    const s = status(l); if (!s || !UUID.test(l.sessionId ?? '')) continue;
    out.push({ id: 'claude:' + l.sessionId, app: 'Claude', title: clean(l.name), status: s, reason: s === 'waiting' ? WAITING_FOR[l.waitingFor] ?? 'Waiting for you' : 'Working', at: l.startedAt ?? now, url: `claude://resume?session=${l.sessionId}` });
  }
  return out;
}

// The end of a session file says whether a turn is running and whether it ended on a question.
export function readTail(text) {
  let running = null, asked = false;
  for (const line of text.split('\n')) {
    let x; try { x = JSON.parse(line); } catch { continue; } // the first line is usually cut in half
    const p = x.payload ?? {};
    if (x.type === 'event_msg' && p.type === 'task_started') { running = true; asked = false; }
    else if (x.type === 'event_msg' && (p.type === 'task_complete' || p.type === 'turn_aborted')) running = false;
    else if (p.type === 'function_call' && /^request_user_input/.test(p.name)) asked = true;
    else if (p.type === 'user_message') asked = false;
  }
  return { running, asked };
}

export function codexSessions({ threads, unread, tail, now, seen = {}, window = DAY }) {
  const out = [];
  for (const t of threads) {
    if (!UUID.test(t.id)) continue;
    const { running, asked, touched = t.at } = tail(t), id = 'codex:' + t.id, opened = (seen[id] ?? 0) >= touched;
    const working = running && now - touched < 30 * 60e3; // a crashed turn never writes its ending
    const s = working ? (asked ? 'waiting' : 'working') : unread.has(t.id) && !opened && now - touched < window ? (asked ? 'waiting' : 'finished') : null; if (!s) continue;
    out.push({ id, app: 'Codex', title: clean(t.title), status: s, reason: s === 'waiting' ? 'Asked a question' : s === 'finished' ? 'Finished' : 'Working', at: touched, url: `codex://threads/${t.id}` });
  }
  return out;
}

const newest = (a, b) => b.at - a.at;
export const SORTS = {
  recent: newest,
  needs: (a, b) => ORDER[a.status] - ORDER[b.status] || newest(a, b),
  app: (a, b) => a.app.localeCompare(b.app) || newest(a, b),
  name: (a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base', numeric: true }) || newest(a, b),
};
// A scheduled task that finished several times is one row, the newest.
export function group(list) {
  const out = [], first = new Map();
  for (const s of [...list].sort(newest)) {
    const key = s.app + s.title, top = s.status === 'finished' && first.get(key);
    if (top) { top.earlier.push(s.id); continue; }
    const row = { ...s, earlier: [] }; if (s.status === 'finished') first.set(key, row); out.push(row);
  }
  return out;
}
export function ago(ms) { const m = Math.max(0, Math.floor(ms / 6e4)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} hr ago` : `${Math.floor(m / 1440)} d ago`; }

// ---------- reading the files
export function createSessionReader({ home, claude, DatabaseSync, now = Date.now, log = () => {} }) {
  const seen = {}, cache = new Map(), warned = new Set(); let front = null;
  const once = (what, e) => { if (!warned.has(what)) { warned.add(what); log(`${what}: ${e.message}`); } };
  const support = path.join(home, 'Library/Application Support/Claude/claude-code-sessions'), codex = path.join(home, '.codex');
  const dirs = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(d, e.name)); } catch { return []; } };

  function records() { // about a thousand small files, so only changed ones are read again
    const found = [];
    for (const folder of dirs(support).flatMap(dirs)) for (const name of fs.readdirSync(folder)) {
      if (!/^local_.*\.json$/.test(name)) continue;
      const file = path.join(folder, name);
      try {
        const m = fs.statSync(file).mtimeMs; let c = cache.get(file);
        if (c?.m !== m) { const { sessionId, cliSessionId, title, isArchived, lastFocusedAt, lastTurnEdgeAt, lastActivityAt } = JSON.parse(fs.readFileSync(file, 'utf8')); cache.set(file, c = { m, r: { sessionId, cliSessionId, title, isArchived, lastFocusedAt, lastTurnEdgeAt, lastActivityAt } }); }
        found.push(c.r);
      } catch { /* being written right now, next pass gets it */ }
    }
    return found;
  }
  function query(file, sql, ...args) { const db = new DatabaseSync(path.join(codex, file), { readOnly: true }); try { return db.prepare(sql).all(...args); } finally { db.close(); } }
  function tail(t) {
    try {
      const fd = fs.openSync(t.file, 'r');
      try {
        const { size, mtimeMs } = fs.fstatSync(fd), key = 'tail:' + t.file, c = cache.get(key); if (c?.m === mtimeMs) return c.r;
        const b = Buffer.alloc(Math.min(size, 512 * 1024)); fs.readSync(fd, b, 0, b.length, size - b.length); // some files are hundreds of MB
        const r = readTail(b.toString('utf8')); r.touched = mtimeMs; r.running ??= now() - mtimeMs < 60e3; cache.set(key, { m: mtimeMs, r }); return r;
      } finally { fs.closeSync(fd); }
    } catch { return { running: false, asked: false }; }
  }
  function unread() {
    const ids = new Set(), walk = v => Array.isArray(v) ? v.forEach(x => ids.add(String(x))) : v && typeof v === 'object' && Object.values(v).forEach(walk);
    for (const { value } of query('.codex-global-state.sqlite', "select value from settings where key = 'electron-thread-read-state-v1'")) walk(JSON.parse(value).unreadByIdentity);
    return ids;
  }

  return {
    markSeen(id) { seen[id] = now(); },
    // Whichever session is on screen counts as seen, even when it finishes while you watch.
    setFront(bundle) { front = bundle; },
    async read() {
      const t = now(), all = [];
      try {
        const live = await claude(), found = records();
        if (front === 'com.anthropic.claudefordesktop') { const top = found.reduce((a, r) => (r.lastFocusedAt ?? 0) > (a?.lastFocusedAt ?? 0) ? r : a, null); if (top) seen['claude:' + top.sessionId] = t; }
        all.push(...claudeSessions({ live, records: found, now: t, seen }));
      } catch (e) { once('Claude sessions', e); }
      if (fs.existsSync(path.join(codex, 'state_5.sqlite'))) try {
        const threads = query('state_5.sqlite', `select id, coalesce(nullif(name, ''), nullif(title, ''), preview) as title, rollout_path as file, updated_at * 1000 as at from threads
          where archived = 0 and coalesce(thread_source, '') != 'subagent' and source not like '{"subagent"%' and updated_at > ? order by updated_at desc limit 60`, Math.floor((t - DAY) / 1000));
        all.push(...codexSessions({ threads, unread: unread(), tail, now: t, seen }));
      } catch (e) { once('Codex sessions', e); }
      return group(all).map(s => ({ ...s, ago: ago(t - s.at) }));
    },
  };
}
