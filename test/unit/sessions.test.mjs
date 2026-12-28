import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { claudeSessions, codexSessions, readTail, arrange, ago, createSessionReader } from '../../lib/sessions.mjs';

const NOW = 1.8e12, MIN = 6e4, DAY = 864e5, id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const record = (n, o = {}) => ({ sessionId: 'local_' + id(n), cliSessionId: id(n), title: 'Task ' + n, isArchived: false, lastFocusedAt: NOW - 60 * MIN, lastTurnEdgeAt: NOW - 5 * MIN, lastActivityAt: NOW - 5 * MIN, ...o });
const claude = (records, live = [], o = {}) => claudeSessions({ records, live, now: NOW, ...o });
const brief = l => l.map(s => `${s.status}: ${s.reason}`);

test('Claude: each kind of waiting is named', () => {
  for (const [waitingFor, reason] of [['permission prompt', 'Needs permission'], ['sandbox request', 'Needs permission'], ['input needed', 'Asked a question'], ['something new', 'Waiting for you'], [undefined, 'Waiting for you']])
    assert.deepEqual(brief(claude([record(1)], [{ sessionId: id(1), status: 'waiting', waitingFor }])), ['waiting: ' + reason]);
  assert.deepEqual(brief(claude([record(1)], [{ sessionId: id(1), kind: 'background', state: 'blocked' }])), ['waiting: Waiting for you']);
});
test('Claude: finished means it ended after you last looked, within a day', () => {
  assert.deepEqual(brief(claude([record(1)])), ['finished: Finished']);
  assert.deepEqual(claude([record(1, { lastFocusedAt: NOW - MIN })]), [], 'already read');
  assert.deepEqual(claude([record(1, { lastTurnEdgeAt: NOW - 2 * DAY, lastFocusedAt: 0 })]), [], 'too old');
  assert.deepEqual(claude([record(1, { isArchived: true })]), [], 'archived');
  assert.deepEqual(claude([record(1)], [], { seen: { ['claude:local_' + id(1)]: NOW - MIN } }), [], 'opened from here');
});
test('Claude: busy is working, and an abandoned prompt is dropped', () => {
  assert.deepEqual(brief(claude([record(1)], [{ sessionId: id(1), status: 'busy' }])), ['working: Working']);
  assert.deepEqual(claude([record(1, { lastActivityAt: NOW - 76 * DAY })], [{ sessionId: id(1), state: 'blocked' }]), []);
});
test('Claude: links use checked ids only', () => {
  assert.equal(claude([record(1)])[0].url, 'claude://claude.ai/epitaxy/local_' + id(1));
  assert.equal(claude([], [{ sessionId: id(2), status: 'waiting', name: 'In a terminal' }])[0].url, 'claude://resume?session=' + id(2));
  assert.deepEqual(claude([record(1, { sessionId: 'local_x/../../y?z' })], [{ sessionId: 'x&y', status: 'waiting' }]), []);
});

const line = (type, payload) => JSON.stringify({ type, payload }), event = type => line('event_msg', { type });
test('Codex: the end of a session file shows running, finished, and asked', () => {
  assert.deepEqual(readTail(['ut in half"}', event('task_started')].join('\n')), { running: true, asked: false });
  assert.deepEqual(readTail([event('task_started'), event('task_complete')].join('\n')), { running: false, asked: false });
  const ask = line('response_item', { type: 'function_call', name: 'request_user_input_async' });
  assert.deepEqual(readTail([event('task_started'), ask, event('task_complete')].join('\n')), { running: false, asked: true });
  assert.deepEqual(readTail([ask, event('user_message'), event('task_started')].join('\n')), { running: true, asked: false }, 'answered');
  assert.deepEqual(readTail('nothing useful'), { running: null, asked: false });
});
test('Codex: unread threads need you, read ones do not', () => {
  const run = (tail, o = {}) => brief(codexSessions({ threads: [{ id: id(1), title: 'T', at: NOW }], unread: new Set([id(1)]), tail: () => ({ touched: NOW - MIN, ...tail }), now: NOW, ...o }));
  assert.deepEqual(run({ running: false }), ['finished: Finished']); assert.deepEqual(run({ running: false, asked: true }), ['waiting: Asked a question']);
  assert.deepEqual(run({ running: true }), ['working: Working']); assert.deepEqual(run({ running: false }, { unread: new Set() }), []);
  assert.deepEqual(run({ running: true, touched: NOW - 60 * MIN }, { unread: new Set() }), [], 'a crashed turn is not working');
  assert.deepEqual(run({ running: false }, { seen: { ['codex:' + id(1)]: NOW } }), [], 'opened from here');
});

test('waiting comes first, and repeats of a finished task share one row', () => {
  const s = (id, status, title, at) => ({ id, app: 'Claude', status, title, at });
  const out = arrange([s('a', 'working', 'W', 9), s('b', 'finished', 'Report', 5), s('c', 'finished', 'Report', 8), s('d', 'waiting', 'Q', 1), s('e', 'waiting', 'Q', 2)]);
  assert.deepEqual(out.map(x => x.id), ['e', 'd', 'c', 'a']); assert.deepEqual(out[2].earlier, ['b']);
});
test('ages read naturally', () => assert.deepEqual([5e3, 3 * MIN, 125 * MIN, 50 * 60 * MIN, -9].map(ago), ['just now', '3 min ago', '2 hr ago', '2 d ago', 'just now']));

test('the reader combines both apps from files on disk', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'controller-home-')); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const desk = path.join(home, 'Library/Application Support/Claude/claude-code-sessions/a/b'), codex = path.join(home, '.codex'); fs.mkdirSync(desk, { recursive: true }); fs.mkdirSync(codex);
  fs.writeFileSync(path.join(desk, `local_${id(1)}.json`), JSON.stringify(record(1))); fs.writeFileSync(path.join(desk, 'local_half.json'), '{"sessionId":');
  const roll = path.join(codex, 'r.jsonl'); fs.writeFileSync(roll, 'x'.repeat(700 * 1024) + '\n' + event('task_started') + '\n' + event('task_complete') + '\n'); fs.utimesSync(roll, (NOW - 2 * MIN) / 1000, (NOW - 2 * MIN) / 1000);
  let db = new DatabaseSync(path.join(codex, 'state_5.sqlite')); db.exec('create table threads (id, name, title, preview, rollout_path, updated_at, archived, thread_source, source)');
  const add = db.prepare('insert into threads values (?, ?, ?, ?, ?, ?, ?, ?, ?)'), at = Math.floor(NOW / 1000) - 120;
  add.run(id(5), '', 'Codex task', '', roll, at, 0, null, 'vscode'); add.run(id(6), '', 'Helper', '', roll, at, 0, 'subagent', 'x'); add.run(id(7), '', 'Old', '', roll, at, 1, null, 'vscode'); db.close();
  db = new DatabaseSync(path.join(codex, '.codex-global-state.sqlite')); db.exec('create table settings (scope, key, value)'); db.prepare('insert into settings values (?, ?, ?)').run('s', 'electron-thread-read-state-v1', JSON.stringify({ unreadByIdentity: { a: { b: [id(5), id(6), id(7)] } } })); db.close();
  const logs = [], reader = createSessionReader({ home, DatabaseSync, now: () => NOW, claude: async () => [], log: m => logs.push(m) });
  assert.deepEqual((await reader.read()).map(s => [s.app, s.title, s.reason, s.ago]), [['Codex', 'Codex task', 'Finished', '2 min ago'], ['Claude', 'Task 1', 'Finished', '5 min ago']]);
  reader.markSeen('codex:' + id(5)); assert.deepEqual((await reader.read()).map(s => s.app), ['Claude']);
  reader.setFront('com.anthropic.claudefordesktop'); assert.deepEqual(await reader.read(), [], 'the session on screen counts as seen'); assert.deepEqual(logs, []);
});
test('one app failing does not hide the other, and is logged once', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'controller-home-')); t.after(() => fs.rmSync(home, { recursive: true, force: true })); const logs = [];
  const r = createSessionReader({ home, DatabaseSync, claude: async () => { throw new Error('not installed'); }, log: m => logs.push(m) }); assert.deepEqual(await r.read(), []); await r.read(); assert.deepEqual(logs, ['Claude sessions: not installed']);
});
