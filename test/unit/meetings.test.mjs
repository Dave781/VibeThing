import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeetings, startOf } from '../../lib/meetings.mjs';

const MIN = 6e4, at = (h, m = 0, day = 28) => new Date(2026, 11, day, h, m).getTime(), START = at(10, 45);
const event = (o = {}) => ({ id: 'e1', title: 'Design review', start: START, end: START + 30 * MIN, people: true, ...o });
const alert = (o = {}) => ({ id: 'a1', title: 'Design review', text: 'Today at 10:45 AM Work', stays: true, ...o }); // as macOS words it, with the calendar's name last
// A clock that only moves when told to. `see` is one answer from the helper, and `look` only lets time pass. Both say what shows.
function setup() {
  let time = 0; const m = createMeetings(() => time), brief = () => { const c = m.current(); return c && `${c.title}${c.starting ? ', starting' : ''}`; };
  return { m, brief, look: t => { time = t; return brief(); }, see: (t, events = [], alerts = [], stacked = false) => { time = t; m.read({ events, alerts, stacked }); return brief(); },
    tap: t => { time = t; m.clear(m.current()); return brief(); }, call: (t, app) => { time = t; m.call(app); return brief(); } };
}
const EARLY = 'Design review', NOW = 'Design review, starting';

test('a meeting shows from 10 minutes before, is starting from 1 minute before, and goes 5 minutes after', () => {
  const { see, look } = setup(); see(START - 20 * MIN, [event()]);
  for (const [t, want] of [[-10 * MIN - 1, null], [-10 * MIN, EARLY], [-MIN - 1, EARLY], [-MIN, NOW], [0, NOW], [5 * MIN - 1, NOW], [5 * MIN, null], [60 * MIN, null]]) assert.equal(look(START + t), want, `${t / MIN} min`);
});
test('the time is ready to read: rounded up before, "starting now" for a minute, then how long ago', () => {
  const words = (start, t) => { const x = setup(); x.see(t, [event({ start })]); return x.m.current().when; };
  for (const [t, want] of [[-10 * MIN, '10:45 AM, in 10 min'], [-9 * MIN - 1, '10:45 AM, in 10 min'], [-9 * MIN, '10:45 AM, in 9 min'], [-MIN - 1, '10:45 AM, in 2 min'], [-MIN, '10:45 AM, in 1 min'], [-1, '10:45 AM, in 1 min'],
    [0, '10:45 AM, starting now'], [MIN - 1, '10:45 AM, starting now'], [MIN, 'Started 1 min ago'], [4 * MIN - 1, 'Started 3 min ago'], [5 * MIN - 1, 'Started 4 min ago']]) assert.equal(words(START, START + t), want, `${t} ms`);
  assert.equal(words(at(12), at(11, 55)), '12:00 PM, in 5 min'); assert.equal(words(at(0, 5, 29), at(23, 58)), '12:05 AM, in 7 min'); assert.equal(words(at(16, 5), at(16)), '4:05 PM, in 5 min');
});
test('the page gets a title, a time, and whether it is starting', () => { const { m, see } = setup(); see(START - 9 * MIN, [event({ title: ' Design review ' })]); const { id, ...rest } = m.current(); assert.equal(typeof id, 'string'); assert.deepEqual(rest, { title: 'Design review', when: '10:45 AM, in 9 min', starting: false }); });

test('a reminder to yourself shows only once the Mac has shown an alert for it', () => {
  const own = [event({ people: false })], { see, look } = setup(); for (const t of [-5 * MIN, -MIN, 0]) assert.equal(see(START + t, own), null, 'the calendar alone is not enough');
  const x = setup(); assert.equal(x.see(START - 30 * MIN, own), null); assert.equal(x.see(START - 15 * MIN, own, [alert({ stays: false })]), EARLY, 'as soon as the Mac does'); assert.equal(x.see(START - 14 * MIN, own), EARLY, 'and after its banner is gone'); assert.equal(x.look(START), NOW); assert.equal(x.look(START + 5 * MIN), null);
  assert.equal(see(START + 2 * MIN, own, [alert()]), NOW); assert.equal(look(START + 5 * MIN), null);
});

test('a tap clears the early alert until the meeting is starting, and then ends it', () => {
  const { see, look, tap } = setup(); see(START - 9 * MIN, [event()]); assert.equal(tap(START - 8 * MIN), null); assert.equal(see(START - 7 * MIN, [event()]), null, 'the next reading does not bring it back');
  assert.equal(look(START - MIN - 1), null); assert.equal(look(START - MIN), NOW); assert.equal(tap(START - 30e3), null); for (const t of [0, 2, 4]) assert.equal(see(START + t * MIN, [event()]), null);
});
test('closing the alert on the Mac does the same, in either stage', () => {
  const { see } = setup(); see(START - 9 * MIN, [event()], [alert()]); assert.equal(see(START - 8 * MIN, [event()]), null); assert.equal(see(START - 2 * MIN, [event()]), null); assert.equal(see(START - MIN, [event()]), NOW);
  const x = setup(); x.see(START - 9 * MIN, [event()], [alert()]); assert.equal(x.see(START, [event()], [alert()]), NOW, 'still up, and now starting'); assert.equal(x.see(START + 5e3, [event()]), null); assert.equal(x.see(START + MIN, [event()]), null);
  const y = setup(); y.see(START - 9 * MIN, [event()]); y.tap(START - 9 * MIN); assert.equal(y.see(START, [event()], [alert({ id: 'a2' })]), NOW); assert.equal(y.see(START + 5e3, [event()]), null, 'an alert that came up later counts too');
});
test('a tap or a close as the meeting starts clears only what was there to see', () => {
  const { m, see, look, brief } = setup(); see(START - MIN - 100, [event()], [alert()]); const shown = m.current(); look(START - MIN); m.clear(shown); assert.equal(brief(), NOW);
  const x = setup(); x.see(START - MIN - 100, [event()], [alert()]); assert.equal(x.see(START - MIN + 1400, [event()]), NOW);
});
test('a banner leaving clears nothing, because banners leave by themselves', () => { const { see } = setup(); see(START - 9 * MIN, [event()], [alert({ stays: false })]); assert.equal(see(START - 8 * MIN, [event()]), EARLY); see(START, [event()], [alert({ id: 'a2', stays: false })]); assert.equal(see(START + 5e3, [event()]), NOW); });
test('not knowing what is on the Mac clears nothing, and it is settled once that is known', () => {
  const { m, see, look, brief } = setup(), unknown = t => { look(t); m.read({ events: [event()], alerts: null, stacked: false }); return brief(); };
  see(START - 9 * MIN, [event()], [alert()]); assert.equal(unknown(START - 8 * MIN), EARLY); assert.equal(see(START - 7 * MIN, [event()], [alert()]), EARLY, 'it was there all along'); unknown(START - 6 * MIN); assert.equal(see(START - 5 * MIN, [event()]), null, 'it was closed meanwhile');
});
test('an alert hidden in a stack is not taken for closed, until the stack is gone', () => {
  const other = alert({ id: 'b1', title: 'Standup', text: '11:30am' }), { see } = setup(); see(START - 9 * MIN, [event()], [alert()]); assert.equal(see(START - 8 * MIN, [event()], [other], true), EARLY);
  assert.equal(see(START - 7 * MIN, [event()], [alert(), other]), EARLY, 'it was only hidden'); see(START - 6 * MIN, [event()], [other], true); assert.equal(see(START - 5 * MIN, [event()], [other]), 'Standup', 'now it is really gone');
});
test('two alerts for one meeting are one alert, cleared when the last is closed', () => {
  const { see } = setup(), pair = [alert(), alert({ id: 'a2', text: '10:45 - 11:15am' })]; see(START - 9 * MIN, [event()], pair); assert.equal(see(START - 8 * MIN, [event()], pair.slice(1)), EARLY); assert.equal(see(START - 7 * MIN, [event()]), null);
  const own = setup(); own.see(START - 9 * MIN, [], pair); assert.equal(own.see(START - 8 * MIN, [], pair.slice(1)), EARLY, 'also without a calendar'); assert.equal(own.see(START - 7 * MIN), null);
  const x = setup(); x.see(START - 9 * MIN, [event()], [alert()]); assert.equal(x.see(START - 8 * MIN, [event()], [alert({ id: 'a2', stays: false })]), EARLY); assert.equal(x.see(START - 7 * MIN, [event()]), null, 'closed while a banner was up');
});

test('joining a call ends both stages from 3 minutes before until 5 minutes after, and only the early one before that', () => { // an early one may be another call
  for (const [t, early, flash] of [[-10 * MIN - 1, false, false], [-10 * MIN, true, false], [-3 * MIN - 1, true, false], [-3 * MIN, true, true], [-2 * MIN, true, true], [0, true, true], [5 * MIN - 1, true, true]]) {
    const { see, look, call } = setup(); see(START - 20 * MIN, [event()]); call(START + t - 1500, null); assert.equal(call(START + t, 'zoom'), null, `${t / MIN} min`); call(START + t + 1500, 'zoom');
    if (t < -MIN) assert.equal(look(START - 2 * MIN), early ? null : EARLY); if (t < 0) assert.equal(look(START), flash ? null : NOW, `starting, after joining at ${t / MIN} min`); assert.equal(look(START + 5 * MIN - 1), flash ? null : NOW);
  }
  const { see, look, tap, call } = setup(); see(START - 9 * MIN, [event()]); tap(START - 9 * MIN); call(START - 3 * MIN, null); call(START - 3 * MIN + 500, 'teams'); assert.equal(look(START), null, 'also after the early one was cleared');
});
test('a call you were already in does not clear a meeting', () => {
  const early = setup(); early.call(START - 12 * MIN, null); early.call(START - 12 * MIN + 1500, 'zoom'); early.see(START - 11 * MIN, [event()]); assert.equal(early.look(START - 9 * MIN), EARLY); assert.equal(early.call(START - 9 * MIN, 'zoom'), EARLY);
  const first = setup(); first.see(START - 9 * MIN, [event()]); assert.equal(first.call(START - 9 * MIN, 'zoom'), EARLY, 'in a call when this started'); assert.equal(first.call(START - 9 * MIN + 500, 'zoom'), EARLY);
  const gap = setup(); gap.call(START - 9 * MIN, null); gap.see(START - 3 * MIN, [event()]); assert.equal(gap.call(START - 3 * MIN, 'zoom'), EARLY, 'nobody was looking when it was joined');
});
test('a call that blinks out for a moment is the same call, and a new or later one is not', () => {
  const start = () => { const x = setup(); x.call(START - 30 * MIN, 'zoom'); x.see(START - 9 * MIN, [event()]); for (let t = -9 * MIN - 5e3; t <= -9 * MIN; t += 500) x.call(START + t, 'zoom'); return x; }, T = START - 9 * MIN;
  const blink = start(); for (let t = 500; t < 10e3; t += 500) blink.call(T + t, null); assert.equal(blink.call(T + 9900, 'zoom'), EARLY);
  const left = start(); for (let t = 500; t <= 10e3; t += 500) left.call(T + t, null); assert.equal(left.call(T + 10500, 'zoom'), null, 'ten seconds later it is another call');
  assert.equal(start().call(T + 500, 'teams'), null, 'so is another app');
});
test('joining one call leaves the alert for a later meeting, and ends one that starts at the same time', () => {
  const both = other => { const x = setup(); x.see(START - 9 * MIN, [event({ title: 'Later', ...other }), event()]); x.call(START - 2 * MIN, null); x.call(START - 2 * MIN + 500, 'zoom'); return x; };
  const x = both({ start: START + 7 * MIN }); assert.equal(x.brief(), 'Later'); assert.equal(x.look(START), 'Later'); assert.equal(both({}).brief(), null, 'you can be in only one of them');
  const z = setup(); z.see(START - 9 * MIN, [event(), event({ title: 'Later', start: START + 5 * MIN })]); z.look(START - MIN); assert.equal(z.tap(START - MIN), 'Later'); z.call(START, null); assert.equal(z.call(START + 500, 'zoom'), 'Later', 'the call is for the one you just cleared');
  const y = setup(); y.see(START - 9 * MIN, [event({ people: false })]); y.call(START - 2 * MIN, null); y.call(START - 2 * MIN + 500, 'zoom'); assert.equal(y.see(START, [event({ people: false })], [alert()]), NOW, 'a reminder that has not come up yet still will');
});

test('of two meetings, the one that is starting shows first, then the earliest, and clearing one shows the next', () => {
  const list = [event({ title: 'Third', start: START + 9 * MIN }), event({ title: 'Second', start: START + 5 * MIN }), event()], { see, look, tap } = setup();
  assert.equal(see(START - 4 * MIN, list), EARLY); assert.equal(tap(START - 4 * MIN), 'Second'); assert.equal(tap(START - 3 * MIN), null); assert.equal(look(START - MIN), NOW, 'starting comes before one that is coming up'); assert.equal(tap(START), 'Third');
  assert.equal(look(START + 4 * MIN), 'Second, starting'); const x = setup(); assert.equal(x.see(START + 4 * MIN, list), NOW, 'the earliest of two that are starting'); assert.equal(x.tap(START + 4 * MIN), 'Second, starting');
});
test('a repeating meeting with the same id shows again the next day', () => {
  const next = event({ start: at(10, 45, 29) }), { see, tap } = setup(); see(START - 2 * MIN, [event()]); tap(START - 2 * MIN); see(START, [event()]); assert.equal(tap(START), null);
  assert.equal(see(next.start - 9 * MIN, [next]), EARLY); assert.equal(see(next.start, [next]), NOW);
});
test('the same meeting in two calendars is one alert', () => { const list = [event({ id: 'x', people: false }), event(), event({ id: 'y', title: 'DESIGN REVIEW ', people: false })], { see, tap } = setup(); assert.equal(see(START - 9 * MIN, list), EARLY); assert.equal(tap(START - 9 * MIN), null); });
test('a meeting that is cancelled or moved goes away, even after the Mac showed an alert for it', () => {
  const { see } = setup(); see(START - 9 * MIN, [event()], [alert()]); assert.equal(see(START - 5 * MIN, [], [alert()]), null, 'cancelled'); assert.equal(see(START, [], []), null);
  const moved = event({ start: START + 15 * MIN }), x = setup(); x.see(START - 9 * MIN, [event()], [alert({ stays: false })]); assert.equal(x.see(START - 4 * MIN, [moved]), null); assert.equal(x.look(START), null); assert.equal(x.see(START + 5 * MIN, [moved]), EARLY); assert.equal(x.m.current().when, '11:00 AM, in 10 min');
});

test('an alert the calendar does not know is a meeting of its own, with the start from its text', () => {
  const { m, see, look } = setup(); assert.equal(see(START - 25 * MIN, [], [alert({ stays: false })]), EARLY); assert.equal(m.current().when, '10:45 AM, in 25 min'); assert.equal(see(START - 20 * MIN), EARLY, 'it stays when its banner leaves'); assert.equal(look(START - MIN), NOW); assert.equal(look(START + 5 * MIN), null);
  const x = setup(); x.see(START - 9 * MIN, [], [alert()]); assert.equal(x.see(START - 8 * MIN), null, 'closed on the Mac'); assert.equal(x.see(START), NOW); assert.equal(x.tap(START), null);
  const y = setup(); y.see(START - 9 * MIN, [], [alert()]); y.call(START - 2 * MIN, null); assert.equal(y.call(START - 2 * MIN + 500, 'zoom'), null); assert.equal(y.look(START), null);
});
test('an alert with no time in it shows only while it is on the Mac, and never as starting', () => {
  const plain = alert({ text: 'Room 4' }), { m, see, tap, call } = setup(); assert.equal(see(START, [], [plain]), EARLY); assert.equal(m.current().when, 'Alert on your computer'); call(START, null); assert.equal(call(START + 500, 'zoom'), EARLY); assert.equal(see(START + 60 * MIN, [], [plain]), EARLY); assert.equal(see(START + 61 * MIN), null);
  assert.equal(see(START + 62 * MIN, [], [{ ...plain, id: 'a2', stays: false }]), EARLY, 'a new one shows again'); assert.equal(tap(START + 62 * MIN), null); assert.equal(see(START + 63 * MIN, [], [{ ...plain, id: 'a2', stays: false }]), null);
});
test('an alert for another day never looks like it is starting now', () => {
  for (const text of ['Tomorrow at 10:45 AM Work', 'Yesterday at 10:45 AM Work', 'Dec 30, 2026 at 10:45 AM Work', 'December 8 at 10:45 AM']) { const { m, see } = setup(); assert.equal(see(START, [], [alert({ text })]), EARLY, text); assert.equal(m.current().when, 'Alert on your computer'); assert.equal(see(START + MIN), null, 'and leaves with the alert'); }
  for (const text of ['Dec 28, 2026 at 10:45 AM Work', 'Today at 10:45 AM Tomorrow Club', 'Today at 10:45 AM May 5 trip']) { const { see } = setup(); assert.equal(see(START, [], [alert({ text })]), NOW, text); }
  assert.equal(startOf('Tomorrow at 10:45 AM', new Date(2027, 0, 1, 10, 45).getTime()), undefined, "also on New Year's Day");
});
test('an alert belongs to the event with its title, whatever case, spaces, or time zone it is written in', () => {
  for (const o of [{ title: '  design REVIEW ', text: 'Room 4' }, { text: '1:45 - 2:15pm' }, { text: 'Room 4' }]) { const { m, see, tap } = setup(); see(START - 9 * MIN, [event({ people: false })], [alert(o)]); assert.equal(m.current().when, '10:45 AM, in 9 min'); assert.equal(tap(START - 9 * MIN), null, 'there is no second one'); }
  const twice = [event({ people: false, start: START + 30 * MIN }), event({ people: false })], when = (t, o) => { const { m, see } = setup(); see(t, twice, [alert(o)]); return m.current().when; };
  assert.equal(when(START - 9 * MIN, { text: '11:15am' }), '11:15 AM, in 39 min', 'the one its text names'); assert.equal(when(START - 9 * MIN, { text: '' }), '10:45 AM, in 9 min', 'or the next one'); assert.equal(when(START + 6 * MIN, { text: '' }), '11:15 AM, in 24 min');
});
test('an alert left on the Mac does not come back when its meeting is over', () => {
  for (const text of ['Today at 10:45 AM Work', 'Room 4']) { const { see } = setup(), left = [alert({ text })]; see(START - 9 * MIN, [event()], left); assert.equal(see(START + 6 * MIN, [event()], left), null, text); assert.equal(see(START + 20 * MIN, [], left), null, 'the calendar no longer lists it'); assert.equal(see(at(8, 0, 29), [], left), null, 'the next morning'); assert.equal(see(at(10, 45, 30), [], left), null); }
  const { see } = setup(), left = [alert()]; assert.equal(see(START - 9 * MIN, [], left), EARLY); assert.equal(see(at(10, 45, 29), [], left), null, 'also without a calendar');
});
test('alerts without an id are told apart by what they say', () => { const { see, tap } = setup(); see(START - 9 * MIN, [], [alert({ id: '' }), alert({ id: '', title: 'Standup', text: 'Today at 10:50 AM' })]); assert.equal(see(START - 8 * MIN, [], [alert({ id: '' }), alert({ id: '', title: 'Standup', text: 'Today at 10:50 AM' })]), EARLY); assert.equal(tap(START - 8 * MIN), 'Standup'); });
test('an alert that came before its event was listed is the same meeting', () => {
  const { see, tap } = setup(); assert.equal(see(START - 90 * MIN, [], [alert()]), EARLY); assert.equal(tap(START - 90 * MIN), null); assert.equal(see(START - 60 * MIN, [event()], [alert()]), null, 'and stays cleared'); assert.equal(see(START, [event()], [alert()]), NOW); assert.equal(tap(START), null);
});

test('the start is the first clock time in the text', () => {
  const now = at(9, 30), clock = t => { const s = startOf(t, now); return s === undefined ? null : new Date(s).toTimeString().slice(0, 5); };
  for (const [text, want] of [['10:00 - 10:30am', '10:00'], ['10:00 – 10:30am', '10:00'], ['10:00am – 10:30am', '10:00'], ['10 – 11am', '10:00'], ['9:30 – 10am', '09:30'], ['10am', '10:00'], ['10:00 to 10:30 a.m.', '10:00'], ['10:00\u202fAM\u2009–\u200910:30\u202fAM', '10:00'],
    ['11:30 - 12:30pm', '11:30'], ['11:30am – 12:30pm', '11:30'], ['11 - 12pm', '11:00'], ['12:00 - 12:30pm', '12:00'], ['12:30 – 1pm', '12:30'], ['12 – 1:30pm', '12:00'], ['1:00 - 1:30pm', '13:00'], ['9:00 - 5:00pm', '09:00'],
    ['14:00 – 15:00', '14:00'], ['09:45', '09:45'], ['Today at 2:15 PM', '14:15'], ['Dec 28, 2026 at 10:00 AM', '10:00'], ['Room 12, 10:00 – 10:30am\ncalendar.google.com', '10:00'], ['Moved from 10:00am to 11:00am', '10:00'],
    ['', null], ['Room 4', null], ['Starts in 10 minutes', null], ['Meeting ID 812 3456 7890', null], ['+1 555 0100', null], ['4 people', null], ['25:00', null], ['10:75', null]]) assert.equal(clock(text), want, JSON.stringify(text));
});
test('near midnight, the start is on the side it is closest to', () => {
  const day = (text, now) => startOf(text, now);
  for (const [text, now, want] of [['12:05am', at(23, 55), at(0, 5, 29)], ['12:05 - 12:30am', at(23, 55), at(0, 5, 29)], ['11:58pm', at(0, 2, 29), at(23, 58)], ['11:45pm – 12:15am', at(23, 40), at(23, 45)], ['11:45 - 12:15am', at(23, 40), at(23, 45)], ['11:45 - 12:15am', at(0, 10, 29), at(23, 45)],
    ['11:58pm', at(23, 50), at(23, 58)], ['12:05am', at(0, 1), at(0, 5)], ['9:00pm', at(8), at(21)], ['9:00am', at(21, 30), at(9)], ['12:30pm', at(11, 55), at(12, 30)]]) assert.equal(day(text, now), want, `${text} at ${new Date(now).toTimeString().slice(0, 5)}`);
  const { m, see, look } = setup(); see(at(23, 55), [], [alert({ text: '12:05am' })]); assert.equal(m.current().when, '12:05 AM, in 10 min'); assert.equal(look(at(0, 4, 29)), NOW); assert.equal(look(at(0, 10, 29)), null);
});
test('the start is right on the day the clocks change', () => {
  const zone = process.env.TZ; process.env.TZ = 'America/New_York';
  try { for (const [y, m, d] of [[2027, 2, 14], [2026, 10, 1]]) assert.equal(startOf('10:00am', new Date(y, m, d, 9, 50).getTime()), new Date(y, m, d, 10).getTime()); } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});
