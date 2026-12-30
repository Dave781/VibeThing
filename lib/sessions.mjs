// Finds the Claude and Codex sessions that are active on this computer: waiting for you, working, or open and idle. Also the ChatGPT chats of the last day.
// One that finished stays until you have looked at it, even if it has closed since.
// Read-only. Claude's live status comes from `claude agents --json`; titles and "last looked at" times come from the
// desktop app's records. Codex comes from its thread database, its unread list, and the end of each session file.
import fs from 'node:fs';
import path from 'node:path';

const DAY = 864e5, WEEK = 7 * DAY, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, DESKTOP_ID = /^local_[A-Za-z0-9-]{1,64}$/;
const WAITING_FOR = { 'permission prompt': 'Needs permission', 'sandbox request': 'Needs permission', 'worker request': 'Needs permission', 'input needed': 'Asked a question', 'dialog open': 'Has a question open' };
const FIELDS = ['sessionId', 'cliSessionId', 'title', 'isArchived', 'lastFocusedAt', 'lastTurnEdgeAt', 'lastActivityAt', 'scheduledTaskId', 'scheduledRunContinued', 'prs', 'workedBranches']; // what is kept of a desktop record
const CHATS = 'sqlite/codex.db'; // inside Codex's folder, because the ChatGPT app is also the Codex app
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 140) || 'Untitled session';

// Code that is not finished: an open pull request, or else a branch without one. Those a session only read about, or that you dismissed, are not its own.
export function unfinished({ prs, workedBranches }) {
  prs = prs ?? []; if (prs.some(p => p.state === 'OPEN' && !p.dismissed && !p.onlySeen)) return 'pr';
  return (workedBranches ?? []).some(b => b && !/^(main|master)$/.test(b) && !prs.some(p => p.branch === b)) ? 'branch' : undefined;
}

export function claudeSessions({ live, records, now, seen = {} }) {
  const byId = new Map(live.map(l => [l.sessionId, l])), out = [];
  const status = l => l?.status === 'waiting' || l?.state === 'blocked' ? 'waiting' : l?.status === 'busy' || l?.state === 'working' ? 'working' : null;
  const add = (id, l, s, { looked = 0, at, ...rest }) => out.push({ id, app: 'Claude', status: s, reason: s === 'waiting' ? WAITING_FOR[l.waitingFor] ?? 'Waiting for you' : s === 'working' ? 'Working' : 'Open', reviewed: s === 'waiting' && looked >= at, looked, at, ...rest });
  for (const r of records) {
    const l = byId.get(r.cliSessionId); byId.delete(r.cliSessionId); if (r.isArchived || !DESKTOP_ID.test(r.sessionId)) continue;
    const id = 'claude:' + r.sessionId, ended = r.lastTurnEdgeAt ?? 0, used = r.lastActivityAt ?? ended, old = now - used > WEEK, looked = Math.max(r.lastFocusedAt ?? 0, seen[id] ?? 0);
    const doing = status(l), since = doing === 'waiting' && l.since || used, over = !doing && ended > 0, news = over && ended > looked, s = doing === 'waiting' && old ? 'idle' : doing ?? (news && now - ended < DAY ? 'finished' : 'idle'); // a question left for a week no longer asks
    if (!l && s !== 'finished') continue;
    add(id, l, s, { looked, at: over ? ended : since, title: clean(r.title), icon: unfinished(r), url: `claude://claude.ai/epitaxy/${r.sessionId}`, task: r.scheduledRunContinued ? null : r.scheduledTaskId, ...(over && { reason: news ? 'Finished' : 'Reviewed' }) });
  }
  for (const l of byId.values()) if (UUID.test(l.sessionId ?? '')) { // running in a terminal, with no desktop record
    const id = 'claude:' + l.sessionId; add(id, l, status(l) ?? 'idle', { looked: seen[id], at: l.since ?? l.startedAt ?? now, title: clean(l.name), url: `claude://resume?session=${l.sessionId}` });
  }
  return out;
}

// The end of a session file says whether a turn is running, whether a question is open, and when it was asked or the turn ended. Codex can go on working after it asks.
export function readTail(text) {
  let running = null, asked = false, ended;
  for (const line of text.split('\n')) {
    let x; try { x = JSON.parse(line); } catch { continue; } // the first line is usually cut in half
    const p = x.payload ?? {};
    if (x.type === 'event_msg' && p.type === 'task_started') { running = true; asked = false; ended = undefined; }
    else if (x.type === 'event_msg' && (p.type === 'task_complete' || p.type === 'turn_aborted')) { running = false; ended = Date.parse(x.timestamp) || undefined; }
    else if (p.type === 'function_call' && /^request_user_input/.test(p.name)) { asked = true; ended = Date.parse(x.timestamp) || undefined; }
    else if (p.type === 'user_message' || p.type === 'message' && p.role === 'user' && /^\s*<send_user_message_question_reply>/.test(p.content?.[0]?.text)) { asked = false; ended = undefined; }
  }
  return { running, asked, ended };
}

export function codexSessions({ threads, unread, open = new Set(), tail, now, seen = {} }) {
  const out = [];
  for (const t of threads) {
    if (!UUID.test(t.id)) continue;
    const { running, asked, ended, touched = t.at } = tail(t), id = 'codex:' + t.id;
    const working = running && now - touched < 30 * 60e3, at = ended ?? touched; // a crashed turn never writes its ending. Opening a thread can touch its file, so when it finished or asked counts, not when the file changed
    const read = (seen[id] ?? 0) >= at || !working && !unread.has(t.id); // the app marks a thread unread only when its turn ends
    const s = now - at >= DAY ? 'idle' : asked ? 'waiting' : working ? 'working' : read ? 'idle' : 'finished'; if (s === 'idle' && !open.has(t.id)) continue;
    out.push({ id, app: 'Codex', title: clean(t.title), status: s, reason: { waiting: 'Asked a question', working: 'Working' }[s] ?? (!read ? 'Finished' : running ? 'Open' : 'Reviewed'), reviewed: s === 'waiting' && read, looked: read ? now : 0, at, url: `codex://threads/${t.id}` });
  }
  return out;
}

// ChatGPT's list does not say which chats are unread or being answered, so they are only listed, and never ask for you.
export const chatGptChats = (chats, now) => chats.filter(c => UUID.test(c.id) && now - c.at < DAY).map(c => ({ id: 'chatgpt:' + c.id, app: 'ChatGPT', title: clean(c.title), icon: 'chat', status: 'idle', reason: 'Chat', reviewed: false, looked: now, at: c.at, url: `https://chatgpt.com/c/${c.id}` }));

const newest = (a, b) => b.at - a.at;
// What needs you and you have not looked at, then what finished, then what you looked at but have not answered, then the rest.
const rank = s => s.status === 'waiting' ? (s.reviewed ? 2 : 0) : { finished: 1, working: 3 }[s.status] ?? 4;
export const SORTS = { // the first is the default
  needs: (a, b) => rank(a) - rank(b) || newest(a, b),
  recent: newest,
  app: (a, b) => a.app.localeCompare(b.app) || newest(a, b),
  name: (a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base', numeric: true }) || newest(a, b),
};
// Repeats share one row, the newest: finished ones with the same title, and idle runs of the same scheduled task.
export function group(list) {
  const out = [], first = new Map();
  for (const s of [...list].sort(newest)) {
    const same = s.status === 'finished' ? s.app + s.title : s.status === 'idle' && s.task, key = same && s.status + same, top = first.get(key);
    if (top) { top.earlier.push(s.id); continue; }
    const row = { ...s, earlier: [] }; if (key) first.set(key, row); out.push(row);
  }
  return out;
}
export function ago(ms) { const m = Math.max(0, Math.floor(ms / 6e4)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} hr ago` : `${Math.floor(m / 1440)} d ago`; }

// ---------- reading the files
export function createSessionReader({ claudeFolders, claudeApp, codexApp, claudeHome, codex, claude, DatabaseSync, now = Date.now, log = () => {} }) {
  const seen = {}, cache = new Map(), warned = new Set(); let front = null, onScreen, live = [], asked = {};
  const once = (what, e) => { if (!warned.has(what)) { warned.add(what); log(`${what}: ${e.message}`); } };
  const dirs = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(d, e.name)); } catch { return []; } };

  // What was made from some files is made again only when one of them has changed. If that fails, as when a database is busy, the last one still stands.
  const stamp = files => files.map(f => f + fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs).join();
  function kept(key, files, make, also = '') {
    const at = stamp(files) + also, c = cache.get(key); if (c?.at === at) return c.value;
    try { const value = make(); cache.set(key, { at, value }); return value; } catch (e) { if (!c) throw e; once(path.basename(key), e); return c.value; }
  }

  // Asking which sessions are running starts a program. So it is asked again only when the files Claude keeps about them have changed, and every five minutes for what they do not show, such as a crash.
  async function running(t) {
    const found = fs.globSync(['sessions/*.json', 'jobs/*/state.json'], { cwd: claudeHome }).map(f => path.join(claudeHome, f)), files = stamp(found); if (files === asked.files && t - asked.at < 300e3) return live; asked = { files, at: t };
    const changed = new Map(found.map(f => { try { return json(f, x => [x.sessionId, x.statusUpdatedAt]); } catch { return []; } })); // when each began waiting. A session's last activity moves on while it waits
    try { live = (await claude()).map(l => { const was = live.find(x => x.sessionId === l.sessionId); return { ...l, since: changed.get(l.sessionId) ?? (!was ? undefined : was.status === l.status && was.state === l.state ? was.since : t) }; }); } catch (e) { asked.at -= 270e3; once('Claude sessions', e); } // keep the last answer, and ask again in half a minute
    return live;
  }

  const json = (file, pick) => kept(file, [file], () => pick(JSON.parse(fs.readFileSync(file, 'utf8')))), pickFields = x => Object.fromEntries(FIELDS.map(k => [k, x[k]]));
  // About a thousand files. Claude changes one by replacing it, which moves the time of its folder, so a folder whose time stands still needs no look. It gets one anyway whenever the program was asked.
  const records = () => claudeFolders().flatMap(dirs).flatMap(dirs).flatMap(folder => kept(folder, [folder], () => fs.readdirSync(folder).filter(f => /^local_.*\.json$/.test(f)).flatMap(f => { try { return json(path.join(folder, f), pickFields); } catch { return []; } }), asked.at)); // one that cannot be read is left out
  // Codex can copy Claude's sessions into itself. A copy is listed only once you have used it in Codex.
  function copies() { try { return json(path.join(codex, 'external_agent_session_imports.json'), x => new Map(x.records.map(r => [r.imported_thread_id, r.imported_at]))); } catch { return new Map(); } }
  // Codex keeps a lock file for every thread it has open.
  function locks() { try { return new Set(fs.readdirSync(path.join(codex, 'thread-writer-locks')).map(f => path.basename(f, '.lock'))); } catch { return new Set(); } }
  function query(what, file, sql, args = [], also = '') { // every change is in the database or in the file beside it
    file = path.join(codex, file); return kept(what, [file, file + '-wal'], () => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(sql).all(...args); } finally { db.close(); } }, also);
  }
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
  // Which threads the app marks unread, and the one it shows.
  function appState() {
    const ids = new Set(), walk = v => Array.isArray(v) ? v.forEach(x => ids.add(String(x))) : v && typeof v === 'object' && Object.values(v).forEach(walk);
    const { 'electron-thread-read-state-v1': unread, 'desktop-last-route-v1': route } = Object.fromEntries(query('Codex app state', '.codex-global-state.sqlite', "select key, value from settings where key in ('electron-thread-read-state-v1', 'desktop-last-route-v1')").map(r => [r.key, r.value]));
    if (unread) walk(JSON.parse(unread).unreadByIdentity); return { unread: ids, shown: /\/local\/([0-9a-f-]{36})/.exec(route)?.[1] ?? null };
  }

  return {
    markSeen(id) { seen[id] = now(); },
    // Whichever session is on screen counts as seen, even when it finishes while you watch.
    setFront(app) { front = app; },
    async read() {
      const t = now(), all = [];
      try {
        const live = await running(t), found = records();
        if (front === claudeApp) { const top = found.reduce((a, r) => (r.lastFocusedAt ?? 0) > (a?.lastFocusedAt ?? 0) ? r : a, null); if (top) seen['claude:' + top.sessionId] = t; }
        all.push(...claudeSessions({ live, records: found, now: t, seen }));
      } catch (e) { once('Claude sessions', e); }
      if (fs.existsSync(path.join(codex, 'state_5.sqlite'))) try {
        const copied = copies(), open = locks(), ids = JSON.stringify([...open]), since = t - DAY, threads = query('Codex threads', 'state_5.sqlite', `select id, coalesce(nullif(name, ''), nullif(title, ''), preview) as title, rollout_path as file, updated_at * 1000 as at, recency_at as used from threads
          where archived = 0 and coalesce(thread_source, '') != 'subagent' and source not like '{"subagent"%' and (updated_at > ? or id in (select value from json_each(?)))`, [Math.floor(since / 1000), ids], ids).filter(x => open.has(x.id) || x.at > since && !(copied.get(x.id) >= x.used));
        const { unread, shown } = appState(); if (shown && (front && front === codexApp || onScreen !== undefined && shown !== onScreen)) seen['codex:' + shown] = t; onScreen = shown; // a change means you just opened it, even if you have left the app since
        all.push(...codexSessions({ threads, unread, open, tail, now: t, seen }));
      } catch (e) { once('Codex sessions', e); }
      if (fs.existsSync(path.join(codex, CHATS))) try {
        all.push(...chatGptChats(query('ChatGPT chats', CHATS, "select thread_id as id, display_title as title, source_updated_at * 1000 as at from local_thread_catalog where host_id like 'chatgpt:%' and missing_candidate = 0 and source_updated_at > ?", [(t - DAY) / 1000]), t));
      } catch (e) { once('ChatGPT chats', e); }
      return group(all).sort((a, b) => (a.status === 'idle') - (b.status === 'idle')).slice(0, 100).map(s => ({ ...s, ago: ago(t - s.at) })); // the newest idle ones, after everything else
    },
  };
}
