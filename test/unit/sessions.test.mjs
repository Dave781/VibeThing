import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { claudeSessions, codexSessions, chatGptChats, unfinished, readTail, group, SORTS, ago, createSessionReader } from '../../lib/sessions.mjs';

const NOW = 1.8e12, MIN = 6e4, DAY = 864e5, id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const record = (n, o = {}) => ({ sessionId: 'local_' + id(n), cliSessionId: id(n), title: 'Task ' + n, isArchived: false, lastFocusedAt: NOW - 60 * MIN, lastTurnEdgeAt: NOW - 5 * MIN, lastActivityAt: NOW - 5 * MIN, ...o });
const running = records => records.map(r => ({ sessionId: r.cliSessionId, status: 'idle' })), claude = (records, live = running(records), o = {}) => claudeSessions({ records, live, now: NOW, ...o });
const brief = l => l.map(s => `${s.status}: ${s.reason}${s.reviewed ? ', seen' : ''}`);

test('Claude: each kind of waiting is named', () => {
  for (const [waitingFor, reason] of [['permission prompt', 'Needs permission'], ['sandbox request', 'Needs permission'], ['input needed', 'Asked a question'], ['something new', 'Waiting for you'], [undefined, 'Waiting for you']])
    assert.deepEqual(brief(claude([record(1)], [{ sessionId: id(1), status: 'waiting', waitingFor }])), ['waiting: ' + reason]);
  assert.deepEqual(brief(claude([record(1)], [{ sessionId: id(1), kind: 'background', state: 'blocked' }])), ['waiting: Waiting for you']);
});
test('Claude: finished means it ended after you last looked, within a day', () => {
  assert.deepEqual(brief(claude([record(1)])), ['finished: Finished']);
  assert.deepEqual(brief(claude([record(1, { lastFocusedAt: NOW - MIN })])), ['idle: Reviewed'], 'already read');
  assert.deepEqual(brief(claude([record(1, { lastTurnEdgeAt: NOW - DAY, lastFocusedAt: 0 })])), ['idle: Finished'], 'a day old');
  assert.deepEqual(brief(claude([record(1)], undefined, { seen: { ['claude:local_' + id(1)]: NOW - MIN } })), ['idle: Reviewed'], 'opened from here');
  assert.deepEqual(brief(claude([record(1, { lastTurnEdgeAt: undefined })])), ['idle: Open'], 'nothing has run in it yet');
});
test('Claude: only sessions running on this computer are listed, and one that finished until you have looked at it', () => {
  const used = d => record(1, { lastActivityAt: NOW - d * DAY, lastTurnEdgeAt: NOW - d * DAY }), looked = record(1, { lastFocusedAt: NOW });
  assert.deepEqual(brief(claude([looked])), ['idle: Reviewed']); assert.deepEqual(claude([looked], []), [], 'closed, and nothing left to check'); assert.deepEqual(brief(claude([record(1)], [])), ['finished: Finished'], 'closed before you looked');
  assert.deepEqual(brief(claude([used(30)])), ['idle: Reviewed'], 'old, but running'); assert.deepEqual(claude([used(1)], []), []); assert.deepEqual(claude([record(1, { isArchived: true })]), [], 'archived, even while it runs'); assert.equal(claude([used(3)])[0].at, NOW - 3 * DAY);
});
test('Claude: looking at one that waits marks it, until it asks again', () => {
  const ask = (o, seen) => brief(claude([record(1, o)], [{ sessionId: id(1), status: 'waiting' }], { seen })); assert.deepEqual(ask({}), ['waiting: Waiting for you']); assert.deepEqual(ask({ lastFocusedAt: NOW - 4 * MIN }), ['waiting: Waiting for you, seen']);
  const seen = { ['claude:local_' + id(1)]: NOW - 4 * MIN }; assert.deepEqual(ask({}, seen), ['waiting: Waiting for you, seen'], 'opened from here'); assert.deepEqual(ask({ lastActivityAt: NOW - 3 * MIN }, seen), ['waiting: Waiting for you']);
});
test('Claude: busy is working, and a question left for a week stays in the list but no longer asks', () => {
  assert.deepEqual(brief(claude([record(1)], [{ sessionId: id(1), status: 'busy' }])), ['working: Working']);
  assert.deepEqual(brief(claude([record(1, { lastActivityAt: NOW - 76 * DAY })], [{ sessionId: id(1), state: 'blocked' }])), ['idle: Open']);
});
test('Claude: a session in a terminal is listed too, and one that waits is marked when you open it', () => {
  const term = (status, o = {}) => [{ sessionId: id(2), status, name: 'In a terminal', startedAt: NOW - 90 * MIN, ...o }]; assert.deepEqual(brief(claude([], term('idle'))), ['idle: Open']); assert.equal(claude([], term('idle'))[0].at, NOW - 90 * MIN);
  const seen = { ['claude:' + id(2)]: NOW - 5 * MIN }; assert.deepEqual(brief(claude([], term('waiting'), { seen })), ['waiting: Waiting for you, seen']); assert.deepEqual(brief(claude([], term('waiting', { since: NOW - MIN }), { seen })), ['waiting: Waiting for you'], 'it asked again');
});
test('Claude: links use checked ids only', () => {
  assert.equal(claude([record(1)])[0].url, 'claude://claude.ai/epitaxy/local_' + id(1));
  assert.equal(claude([], [{ sessionId: id(2), status: 'waiting', name: 'In a terminal' }])[0].url, 'claude://resume?session=' + id(2));
  assert.deepEqual(claude([record(1, { sessionId: 'local_x/../../y?z' })], [{ sessionId: 'x&y', status: 'waiting' }]), []);
});

test('Claude: the icon says which code is not finished, an open pull request before a branch, and nothing once it is merged', () => {
  const pr = (state, branch, o) => ({ state, branch, ...o }), is = (want, prs, workedBranches, why) => assert.equal(unfinished({ prs, workedBranches }), want, why);
  is(undefined, undefined, undefined, 'no code'); is(undefined, null, null); is(undefined, [], ['main', 'master', ''], 'only the main branch'); is('branch', undefined, ['main', 'fix-login']); is('branch', [], ['team/main'], 'a branch that only ends like the main one');
  is('pr', [pr('OPEN', 'fix-login')], ['fix-login']); is('pr', [pr('MERGED', 'a'), pr('OPEN', 'b')], ['a', 'b', 'c'], 'before a branch'); for (const state of ['MERGED', 'CLOSED']) is(undefined, [pr(state, 'fix-login')], ['fix-login'], state);
  is('branch', [pr('MERGED', 'a')], ['a', 'b'], 'a new branch after the merge'); is(undefined, [pr('OPEN', 'theirs', { onlySeen: true })], [], 'only read about'); is(undefined, [pr('OPEN', 'a', { dismissed: true })], ['a'], 'dismissed in Claude');
  assert.equal(claude([record(1, { prs: [pr('OPEN', 'a')] })])[0].icon, 'pr');
});
test('ChatGPT: chats of the last day are listed, and never ask for you', () => {
  const [c, ...rest] = chatGptChats([{ id: id(1), title: ' A  chat ', at: NOW - 5 * MIN }, { id: id(2), title: 'Old', at: NOW - DAY }, { id: 'x/../y', title: 'Bad id', at: NOW }], NOW); assert.deepEqual(rest, []);
  assert.deepEqual([c.app, c.title, c.icon, c.status, c.at, c.url], ['ChatGPT', 'A chat', 'chat', 'idle', NOW - 5 * MIN, 'https://chatgpt.com/c/' + id(1)]);
});

const line = (type, payload, timestamp) => JSON.stringify({ timestamp, type, payload }), event = (type, at) => line('event_msg', { type }, at && new Date(at).toISOString());
test('Codex: the end of a session file shows running, finished, and asked', () => {
  assert.deepEqual(readTail(['ut in half"}', event('task_started')].join('\n')), { running: true, asked: false, ended: undefined });
  assert.deepEqual(readTail([event('task_started'), event('task_complete')].join('\n')), { running: false, asked: false, ended: undefined });
  const ask = line('response_item', { type: 'function_call', name: 'request_user_input_async' });
  assert.deepEqual(readTail([event('task_started'), ask, event('task_complete')].join('\n')), { running: false, asked: true, ended: undefined });
  assert.deepEqual(readTail([ask, event('user_message'), event('task_started')].join('\n')), { running: true, asked: false, ended: undefined }, 'answered');
  assert.deepEqual(readTail('nothing useful'), { running: null, asked: false, ended: undefined });
  assert.equal(readTail([event('task_started'), event('task_complete', NOW)].join('\n')).ended, NOW, 'when it finished'); assert.equal(readTail([event('task_complete', NOW), event('task_started')].join('\n')).ended, undefined, 'it is running again');
});
test('Codex: unread threads need you, and read ones stay in the list while they are open', () => {
  const run = (tail, o = {}) => brief(codexSessions({ threads: [{ id: id(1), title: 'T', at: NOW }], unread: new Set([id(1)]), open: new Set([id(1)]), tail: () => ({ touched: NOW - MIN, ...tail }), now: NOW, ...o })), read = { unread: new Set() }, seen = { seen: { ['codex:' + id(1)]: NOW } };
  assert.deepEqual(run({ running: false }), ['finished: Finished']); assert.deepEqual(run({ running: false, asked: true }), ['waiting: Asked a question']);
  assert.deepEqual(run({ running: true }), ['working: Working']); assert.deepEqual(run({ running: false }, read), ['idle: Reviewed']);
  assert.deepEqual(run({ running: true, touched: NOW - 60 * MIN }, read), ['idle: Open'], 'a crashed turn is not working');
  assert.deepEqual(run({ running: false }, seen), ['idle: Reviewed'], 'opened from here');
  for (const o of [read, seen]) assert.deepEqual(run({ running: false, asked: true }, o), ['waiting: Asked a question, seen'], 'read, and still not answered');
  assert.deepEqual(run({ running: true, asked: true }, read), ['waiting: Asked a question'], 'a turn that waits for you is not in the unread list yet'); assert.deepEqual(run({ running: false, asked: true, touched: NOW - 2 * DAY }), ['idle: Finished'], 'an old question no longer asks');
  const closed = { open: new Set() }; assert.deepEqual(run({ running: false }, { ...read, ...closed }), [], 'closed, and nothing left to check'); assert.deepEqual(run({ running: false }, closed), ['finished: Finished'], 'closed before you looked'); assert.deepEqual(run({ running: true }, closed), ['working: Working']);
});
test('Codex: one that finished over a day ago is idle, read or not', () => {
  const threads = [{ id: id(1), title: 'New', at: NOW - DAY + 1 }, { id: id(2), title: 'Old', at: NOW - DAY }, { id: id(3), title: 'Old and unread', at: NOW - 3 * DAY }], out = codexSessions({ threads, unread: new Set([id(3)]), open: new Set(threads.map(t => t.id)), tail: () => ({ running: false }), now: NOW });
  assert.deepEqual(brief(out), ['idle: Reviewed', 'idle: Reviewed', 'idle: Finished']); assert.equal(out[2].at, NOW - 3 * DAY);
});

const row = (id, app, status, title, at, o) => ({ id, app, status, title, at, ...o });
test('a session keeps the time it finished, however it was opened or touched since', () => {
  const [c] = claude([record(1, { lastTurnEdgeAt: NOW - 90 * MIN, lastActivityAt: NOW - MIN, lastFocusedAt: NOW })]); assert.deepEqual([c.reason, c.at], ['Reviewed', NOW - 90 * MIN]);
  const [x] = codexSessions({ threads: [{ id: id(1), title: 'T', at: NOW }], unread: new Set(), open: new Set([id(1)]), tail: () => ({ running: false, asked: false, ended: NOW - 3 * DAY, touched: NOW - MIN }), now: NOW }); assert.deepEqual([x.status, x.at], ['idle', NOW - 3 * DAY]);
});
test('needs you: what has to be checked first, by priority, then everything else by when it finished', () => {
  const rows = [['reviewed long ago', 'idle', 10], ['still waiting', 'waiting', 90, true], ['reviewed just now', 'idle', 80], ['finished first', 'finished', 20], ['working', 'working', 95], ['asks you', 'waiting', 5], ['finished last', 'finished', 70]].map(([id, status, at, reviewed = false]) => ({ ...row(id, 'Claude', status, id, at), reviewed }));
  assert.deepEqual(rows.sort(SORTS.needs).map(r => r.id), ['asks you', 'finished last', 'finished first', 'still waiting', 'working', 'reviewed just now', 'reviewed long ago']);
});
test('repeats of a finished task share one row, the newest, and waiting ones never merge', () => {
  const out = group([row('b', 'Claude', 'finished', 'Report', 5), row('c', 'Claude', 'finished', 'Report', 8), row('x', 'Codex', 'finished', 'Report', 7), row('d', 'Claude', 'waiting', 'Report', 1), row('e', 'Claude', 'waiting', 'Report', 2)]);
  assert.deepEqual(out.map(x => x.id), ['c', 'x', 'e', 'd']); assert.deepEqual(out[0].earlier, ['b']);
});
test('idle sessions share a row only when they are runs of one scheduled task', () => {
  const list = [row('a', 'Claude', 'idle', 'Report', 9, { task: 't1' }), row('b', 'Claude', 'idle', 'Report', 8, { task: 't1' }), row('c', 'Claude', 'idle', 'Report', 7, { task: 't2' }), row('d', 'Claude', 'idle', 'Report', 6), row('e', 'Codex', 'idle', 'Report', 5), row('f', 'Claude', 'finished', 'Report', 4, { task: 't1' }), row('g', 'Codex', 'idle', 'Report', 3)];
  assert.deepEqual(group(list).map(x => x.id + x.earlier), ['ab', 'c', 'd', 'e', 'f', 'g']);
  const run = (n, o) => record(n, { title: 'Daily report', scheduledTaskId: 'daily', lastFocusedAt: NOW, ...o }); assert.equal(group(claude([run(1), run(2), run(3, { scheduledRunContinued: true })])).length, 2, 'a run you went on with is a session of its own');
});
test('each sort puts the right one first, newest first within a tie', () => {
  const list = [row('a', 'Codex', 'finished', 'beta 10', 9), row('b', 'Claude', 'waiting', 'Beta 2', 3), row('c', 'Claude', 'working', 'alpha', 7), row('d', 'Claude', 'waiting', 'gamma', 5)], by = k => [...list].sort(SORTS[k]).map(x => x.id).join('');
  assert.equal(by('recent'), 'acdb'); assert.equal(by('needs'), 'dbac'); assert.equal(by('app'), 'cdba'); assert.equal(by('name'), 'cbad');
});
test('Needs you goes from what asks for you, to what finished, to what you have seen', () => {
  const list = [row('idle', 'Codex', 'idle', 'a', 9), row('working', 'Codex', 'working', 'b', 8), row('seen', 'Codex', 'waiting', 'c', 7, { reviewed: true }), row('finished', 'Codex', 'finished', 'd', 6), row('waiting', 'Codex', 'waiting', 'e', 5)];
  assert.deepEqual([...list].sort(SORTS.needs).map(x => x.id), ['waiting', 'finished', 'seen', 'working', 'idle']); assert.deepEqual([...list].sort(SORTS.recent).map(x => x.id), ['idle', 'working', 'seen', 'finished', 'waiting']);
});
test('Codex: a question counts from when it was asked, not from what the thread wrote after it, and a reply ends it', () => {
  const ask = line('response_item', { type: 'function_call', name: 'request_user_input_async' }, new Date(NOW - 9 * MIN).toISOString()), say = text => line('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] }), read = (...more) => { const { asked, ended, running } = readTail([event('task_started'), ask, line('response_item', { type: 'reasoning' }, new Date(NOW).toISOString()), ...more].join('\n')); return [running, asked, ended]; };
  assert.deepEqual(read(), [true, true, NOW - 9 * MIN]); assert.deepEqual(read(say('<environment_context>')), [true, true, NOW - 9 * MIN], 'something the app added is not a reply');
  assert.deepEqual(read(say('<send_user_message_question_reply>yes')), [true, false, undefined]); assert.deepEqual(read(event('task_complete', NOW)), [false, true, NOW]);
});
test('a Claude session that waits alerts from when it began to wait, however busy it looks since', () => {
  const alerts = (looked, since) => { const [s] = claude([record(1, { lastFocusedAt: NOW - looked * MIN, lastActivityAt: NOW })], [{ sessionId: id(1), status: 'waiting', since: since && NOW - since * MIN }]); return s.looked < s.at; };
  assert.equal(alerts(2, 3), false, 'opened after it asked'); assert.equal(alerts(3, 2), true, 'asked again since'); assert.equal(alerts(2), true, 'without that time, its last activity has to do');
});
test('opening a thread in Codex or Claude clears its alert, and it stays cleared after you leave the app', async t => {
  const x = disk(t), file = path.join(x.codex, 'r.jsonl'), iso = ms => new Date(ms).toISOString(), alerts = async (after = 5e3) => { x.time += after; return (await x.reader.read()).filter(s => s.status === 'waiting' && s.looked < s.at).map(s => s.app).join(); };
  const state = new DatabaseSync(path.join(x.codex, 'state_5.sqlite')), global = new DatabaseSync(path.join(x.codex, '.codex-global-state.sqlite')); t.after(() => { state.close(); global.close(); }); global.exec('create table settings (scope, key, value, primary key (scope, key))');
  state.exec('create table threads (id, name, title, preview, rollout_path, updated_at, archived, thread_source, source, recency_at)'); for (const n of [5, 6]) state.prepare("insert into threads values (?, '', ?, '', ?, ?, 0, null, 'vscode', 1)").run(id(n), 'Thread ' + n, n === 5 ? file : '', NOW / 1000);
  const show = route => global.prepare("insert or replace into settings values ('s', 'desktop-last-route-v1', ?)").run(JSON.stringify(route)), work = more => { fs.appendFileSync(file, more + '\n'); fs.utimesSync(file, x.time / 1000, x.time / 1000); }, ask = () => work(line('response_item', { type: 'function_call', name: 'request_user_input_async' }, iso(x.time)));
  show('/local/' + id(5)); work(event('task_started')); ask(); assert.equal(await alerts(), 'Codex', 'on screen when the controller started, which does not say that you saw it');
  show('/c/' + id(9)); assert.equal(await alerts(), 'Codex', 'another chat'); show({ route: '/local/' + id(5), row: {} }); assert.equal(await alerts(), '', 'opened, and left before the next look at which app is in front');
  x.time += MIN; work(line('response_item', { type: 'reasoning' }, iso(x.time))); assert.equal(await alerts(), '', 'it went on working'); ask(); assert.equal(await alerts(), 'Codex', 'a new question');
  x.reader.setFront('codex'); assert.equal(await alerts(), '', 'on screen'); x.reader.setFront('other'); assert.equal(await alerts(), '', 'and after');

  const session = (o, at) => { const f = path.join(x.home, '.claude/sessions/1.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ sessionId: id(1), statusUpdatedAt: at })); fs.utimesSync(f, at / 1000, at / 1000); x.save(record(1, { lastActivityAt: at, ...o })); };
  x.live = [{ sessionId: id(1), status: 'waiting' }]; const asked = x.time; session({}, asked); assert.equal(await alerts(), 'Claude'); x.save(record(1, { lastActivityAt: asked, lastFocusedAt: x.time })); assert.equal(await alerts(), '', 'opened');
  x.save(record(1, { lastFocusedAt: x.time - 5e3, lastActivityAt: x.time })); assert.equal(await alerts(), '', 'its activity moved on while it waits'); session({ lastFocusedAt: asked }, x.time); assert.equal(await alerts(), 'Claude', 'it asks again');
});
test('ages read naturally', () => assert.deepEqual([5e3, 3 * MIN, 125 * MIN, 50 * 60 * MIN, -9].map(ago), ['just now', '3 min ago', '2 hr ago', '2 d ago', 'just now']));

// A home folder with both apps' files in it. `live` is what the claude program answers, and `asked` counts how often it was started.
function disk(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'controller-home-')); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const x = { home, desk: path.join(home, 'claude/a/b'), codex: path.join(home, '.codex'), logs: [], live: [], asked: 0, time: NOW }; fs.mkdirSync(x.desk, { recursive: true }); fs.mkdirSync(x.codex);
  x.save = r => { const file = path.join(x.desk, r.sessionId + '.json'); fs.writeFileSync(file + '.tmp', JSON.stringify(r)); fs.renameSync(file + '.tmp', file); }; // replaced, as Claude does
  x.touch = f => { const file = path.join(home, '.claude', f); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '{}'); fs.utimesSync(file, ++x.touches, x.touches); }; x.touches = 1e9; // a new time on every change
  x.open = (...ns) => { const d = path.join(x.codex, 'thread-writer-locks'); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d); for (const n of ns) fs.writeFileSync(path.join(d, id(n) + '.lock'), ''); }; // the threads Codex has open
  class Database extends DatabaseSync { constructor(...a) { if (x.locked) throw new Error('database is locked'); super(...a); x.opened++; } } x.opened = 0;
  x.reader = createSessionReader({ claudeFolders: () => [path.join(home, 'claude')], claudeApp: 'claude', codexApp: 'codex', claudeHome: path.join(home, '.claude'), codex: x.codex, DatabaseSync: Database, now: () => x.time, claude: async () => { x.asked++; if (x.live instanceof Error) throw x.live; return typeof x.live === 'function' ? x.live() : x.live; }, log: m => x.logs.push(m) });
  return x;
}
test('the reader combines both apps from files on disk', async t => {
  const x = disk(t), { desk, codex, logs, reader, save } = x; save(record(1)); x.live = running([record(1)]); x.open(5, 8, 11); fs.writeFileSync(path.join(desk, 'local_half.json'), '{"sessionId":');
  const roll = path.join(codex, 'r.jsonl'); fs.writeFileSync(roll, 'x'.repeat(700 * 1024) + '\n' + event('task_started') + '\n' + event('task_complete') + '\n'); fs.utimesSync(roll, (NOW - 2 * MIN) / 1000, (NOW - 2 * MIN) / 1000);
  let db = new DatabaseSync(path.join(codex, 'state_5.sqlite')); db.exec('create table threads (id, name, title, preview, rollout_path, updated_at, archived, thread_source, source, recency_at)');
  const at = Math.floor(NOW / 1000) - 120, put = db.prepare('insert into threads values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'), add = (n, title, { when = at, archived = 0, from = null, used = when, file = roll } = {}) => put.run(id(n), '', title, '', file, when, archived, from, 'vscode', used);
  add(5, 'Codex task'); add(6, 'Helper', { from: 'subagent' }); add(7, 'Old', { archived: 1 }); const old = path.join(codex, 'old.jsonl'); fs.writeFileSync(old, event('task_complete', (at - 6 * 86400) * 1000) + '\n'); add(8, 'Last week', { when: at - 5 * 86400, file: old }); add(9, 'Not open', { when: at - 60 });
  add(10, 'Copied from Claude', { used: at - 9000 }); add(11, 'Copied, then used in Codex', { when: at - 60 }); db.close();
  fs.writeFileSync(path.join(codex, 'external_agent_session_imports.json'), JSON.stringify({ records: [10, 11].map(n => ({ imported_thread_id: id(n), imported_at: at - 100 })) }));
  db = new DatabaseSync(path.join(codex, '.codex-global-state.sqlite')); db.exec('create table settings (scope, key, value)'); db.prepare('insert into settings values (?, ?, ?)').run('s', 'electron-thread-read-state-v1', JSON.stringify({ unreadByIdentity: { a: { b: [id(5), id(6), id(7)] } } })); db.close();
  const rows = async () => (await reader.read()).map(s => [s.app, s.title, s.status, s.reason, s.ago]), rest = [['Codex', 'Copied, then used in Codex', 'idle', 'Reviewed', '2 min ago'], ['Codex', 'Last week', 'idle', 'Reviewed', '6 d ago']];
  assert.deepEqual(await rows(), [['Codex', 'Codex task', 'finished', 'Finished', '2 min ago'], ['Claude', 'Task 1', 'finished', 'Finished', '5 min ago'], ...rest]);
  reader.markSeen('codex:' + id(5)); assert.deepEqual((await rows())[1], ['Codex', 'Codex task', 'idle', 'Reviewed', '2 min ago']);
  reader.setFront('claude'); assert.deepEqual((await rows()).find(r => r[0] === 'Claude'), ['Claude', 'Task 1', 'idle', 'Reviewed', '5 min ago'], 'the session on screen counts as seen'); assert.deepEqual(logs, []);
});
test('Codex databases are opened only when they have changed, and a busy one keeps its last answer', async t => {
  const x = disk(t), state = new DatabaseSync(path.join(x.codex, 'state_5.sqlite')), global = new DatabaseSync(path.join(x.codex, '.codex-global-state.sqlite')); t.after(() => { state.close(); global.close(); });
  x.open(1, 2); for (const db of [state, global]) db.exec('pragma journal_mode = wal'); state.exec('create table threads (id, name, title, preview, rollout_path, updated_at, archived, thread_source, source, recency_at)'); global.exec('create table settings (scope, key, value)');
  const add = n => state.prepare("insert into threads values (?, '', ?, '', '', ?, 0, null, 'vscode', 1)").run(id(n), 'Thread ' + n, NOW / 1000 - 6 * 86400 - n), titles = async () => (await x.reader.read()).map(s => s.title).join();
  add(1); assert.equal(await titles(), 'Thread 1'); assert.equal(x.opened, 2); await titles(); assert.equal(x.opened, 2, 'nothing changed');
  x.locked = true; add(2); assert.equal(await titles(), 'Thread 1'); assert.deepEqual(x.logs, ['Codex threads: database is locked']); x.locked = false; assert.equal(await titles(), 'Thread 1,Thread 2'); assert.equal(x.opened, 3, 'only the one that changed');
  x.open(2); assert.equal(await titles(), 'Thread 2', 'closed in Codex, although the database is the same'); assert.equal(x.opened, 4);
});
test('chats come from the ChatGPT app\'s list on disk, leave after a day, and never hide the rest', async t => {
  const x = disk(t); x.save(record(1, { prs: [{ state: 'MERGED', branch: 'a' }], workedBranches: ['a', 'b'] })); const rows = async () => (await x.reader.read()).map(s => [s.title, s.icon, s.ago].join()), mine = 'Task 1,branch,5 min ago'; assert.deepEqual(await rows(), [mine], 'without the app');
  const file = path.join(x.codex, 'sqlite/codex.db'); fs.mkdirSync(path.dirname(file)); const db = new DatabaseSync(file); t.after(() => db.close()); db.exec('create table local_thread_catalog (host_id, thread_id, display_title, source_updated_at, missing_candidate)');
  const add = (n, title, { host = 'chatgpt:account', ago = 2 * MIN, gone = 0 } = {}) => db.prepare('insert into local_thread_catalog values (?, ?, ?, ?, ?)').run(host, id(n), title, (NOW - ago) / 1000, gone);
  add(1, 'New chat'); add(2, 'Older chat', { ago: 23 * 60 * MIN }); add(3, 'Last week', { ago: 7 * DAY }); add(4, 'Deleted', { gone: 1 }); add(5, 'A Codex thread', { host: 'local' });
  assert.deepEqual(await rows(), [mine, 'New chat,chat,2 min ago', 'Older chat,chat,23 hr ago']); assert.equal(x.opened, 1); x.time += 2 * 60 * MIN; assert.deepEqual((await rows()).map(r => r.split(',')[0]), ['Task 1', 'New chat'], 'a day has passed for the older one'); assert.equal(x.opened, 1, 'and nothing was read again');
  db.exec('drop table local_thread_catalog'); const y = createSessionReader({ claudeFolders: () => [path.join(x.home, 'claude')], claudeApp: 'claude', claudeHome: x.home, codex: x.codex, DatabaseSync, now: () => NOW, claude: async () => [], log: m => x.logs.push(m) }); assert.deepEqual([(await y.read()).length, (await y.read()).length], [1, 1]); assert.equal(x.logs.length, 1); assert.match(x.logs[0], /^ChatGPT chats: /);
});
test('when asking Claude fails, the last answer stands and it is asked again half a minute later', async t => {
  const x = disk(t); x.save(record(1)); x.live = [{ sessionId: id(1), status: 'waiting' }]; x.touch('sessions/1.json'); const status = async () => (await x.reader.read())[0].status; assert.equal(await status(), 'waiting');
  x.live = new Error('timed out'); x.touch('sessions/1.json'); assert.equal(await status(), 'waiting'); assert.equal(x.asked, 2); x.live = []; x.time += 29e3; assert.equal(await status(), 'waiting'); assert.equal(x.asked, 2, 'not over and over'); x.time += 1e3; assert.notEqual(await status(), 'waiting'); assert.equal(x.asked, 3);
});
test('the list holds 100: everything that is not idle, then the newest idle ones', async t => {
  const x = disk(t), { reader, save } = x, idle = n => record(n, { lastFocusedAt: NOW, lastActivityAt: NOW - n * MIN }), old = [81, 82].map(n => record(n, { lastTurnEdgeAt: NOW - 20 * 60 * MIN, lastFocusedAt: 0, lastActivityAt: NOW - 20 * 60 * MIN }));
  for (let n = 101; n <= 210; n++) { save(idle(n)); x.live.push({ sessionId: id(n), status: 'idle' }); } old.forEach(save); const list = await reader.read(); assert.equal(list.length, 100); assert.deepEqual(list.filter(s => s.status === 'finished').map(s => s.title), ['Task 81', 'Task 82']);
  assert.deepEqual(list.filter(s => s.status === 'idle').map(s => s.title), Array.from({ length: 98 }, (_, i) => 'Task ' + (i + 101)));
});
test('a session that is new, renamed, or archived shows that at the next read', async t => {
  const x = disk(t), { save } = x, titles = async () => { x.time += 5000; return (await x.reader.read()).map(s => s.title).join(); }; save(record(1)); assert.equal(await titles(), 'Task 1'); save(record(1, { title: 'Renamed' })); assert.equal(await titles(), 'Renamed');
  save(record(2, { lastActivityAt: NOW, lastTurnEdgeAt: NOW })); assert.equal(await titles(), 'Task 2,Renamed'); save(record(1, { isArchived: true })); assert.equal(await titles(), 'Task 2');
  fs.writeFileSync(path.join(x.desk, `local_${id(2)}.json`), JSON.stringify(record(2, { title: 'Changed in place' }))); x.touch('sessions/1.json'); assert.equal(await titles(), 'Changed in place', 'should Claude ever do that, it shows when a status changes');
});
test('while nothing changes, a read does not look at every record', async t => {
  const { reader, save } = disk(t); for (let n = 1; n <= 40; n++) save(record(n)); await reader.read(); const stat = t.mock.method(fs, 'statSync'), read = t.mock.method(fs, 'readFileSync'); assert.equal((await reader.read()).length, 40);
  assert.ok(stat.mock.callCount() < 10, `${stat.mock.callCount()} looks`); assert.equal(read.mock.callCount(), 0); save(record(7, { title: 'Changed' })); await reader.read(); assert.equal(read.mock.callCount(), 1, 'and reads only the one that changed');
});
test('one app failing does not hide the other, and is logged once', async t => {
  const x = disk(t); x.live = new Error('not installed'); x.save(record(1)); assert.deepEqual(brief(await x.reader.read()), ['finished: Finished'], 'what is on disk still shows'); x.time += 5 * MIN; await x.reader.read(); assert.equal(x.asked, 2); assert.deepEqual(x.logs, ['Claude sessions: not installed']);
});

test('the claude program starts only when a file about a running session changed, and every five minutes besides', async t => {
  const x = disk(t), pass = async (s, want, why) => { x.time += s * 1000; await x.reader.read(); assert.equal(x.asked, want, why); };
  await pass(0, 1, 'also when there are no such files'); for (let i = 0; i < 59; i++) await pass(5, 1, 'nothing changed'); await pass(5, 2, 'five minutes have passed');
  x.touch('sessions/4321.json'); await pass(5, 3, 'one started'); await pass(5, 3); x.touch('sessions/4321.json'); await pass(5, 4, 'it changed'); x.touch('jobs/ab12/state.json'); await pass(5, 5, 'a job, one folder further down'); fs.rmSync(path.join(x.home, '.claude/sessions/4321.json')); await pass(5, 6, 'it ended');
  x.touch('sessions/4321.abc.key'); x.touch('jobs/ab12/timeline.jsonl'); await pass(5, 6, 'those say nothing about status');
});
test('a change while the program runs is not missed, and a failure keeps the last answer', async t => {
  const x = disk(t); x.save(record(1)); x.live = () => { x.touch('sessions/1.json'); return [{ sessionId: id(1), status: 'busy' }]; }; assert.deepEqual(brief(await x.reader.read()), ['working: Working']); x.live = [{ sessionId: id(1), status: 'waiting' }]; assert.deepEqual(brief(await x.reader.read()), ['waiting: Waiting for you']);
  x.live = new Error('busy'); x.touch('sessions/1.json'); assert.deepEqual(brief(await x.reader.read()), ['waiting: Waiting for you']); x.live = []; x.touch('sessions/1.json'); assert.deepEqual(brief(await x.reader.read()), ['finished: Finished']);
});
test('a session in a terminal is as old as its last change of status', async t => {
  const x = disk(t), say = async (status, minutes) => { x.time += minutes * MIN; x.touch('sessions/2.json'); x.live = [{ sessionId: id(2), name: 'In a terminal', status, startedAt: NOW - 90 * MIN }]; const [s] = await x.reader.read(); return `${s.status}, ${s.ago}${s.reviewed ? ', seen' : ''}`; };
  assert.equal(await say('waiting', 1), 'waiting, 1 hr ago'); x.reader.markSeen('claude:' + id(2)); assert.equal(await say('waiting', 1), 'waiting, 1 hr ago, seen'); await say('busy', 1); assert.equal(await say('busy', 3), 'working, 3 min ago'); assert.equal(await say('waiting', 1), 'waiting, just now', 'it asks again, so it is no longer seen');
});
