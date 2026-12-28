// Decides when to show a meeting alert and when to take it away. No I/O: what the Mac sees and the clock are passed in.
const MIN = 6e4, EARLY = 10 * MIN, SOON = MIN, LATE = 5 * MIN, JOINING = 3 * MIN, DAY = 1440 * MIN, BLINK = 10e3;
// A clock time. When only the end of a range says am or pm, as in "10:00 - 10:30am", the end is part of the match.
const CLOCK = /\b(2[0-3]|1\d|0?\d)(?::([0-5]\d))?\s*(?:([ap])\.?m\b|(?:[-–—]|to)\s*(1\d|0?\d)(?::([0-5]\d))?\s*([ap])\.?m\b)?/gi;
const DAY_NAME = /\b(?:(tomorrow|yesterday)|((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d+))\b/i;
const minutes = (h, m, half) => (half ? h % 12 + (/p/i.test(half) ? 12 : 0) : +h) * 60 + +(m ?? 0);

// When the meeting in an alert starts: the first clock time in its text, today. Nothing if it has none, or if the words before it name another day.
export function startOf(text, now) {
  for (const { index, 1: h, 2: m, 3: half, 4: endH, 5: endM, 6: endHalf } of text.matchAll(CLOCK)) {
    if (!m && !half && !endHalf) continue; // only a number
    const d = new Date(now), [, other, date] = text.slice(0, index).match(DAY_NAME) ?? []; if (other || date && new Date(`${date} ${d.getFullYear()}`).toDateString() !== d.toDateString()) return;
    let at = minutes(h, m, half ?? endHalf); if (endHalf && at > minutes(endH, endM, endHalf)) at -= 720; // 11:30 - 12:30pm starts in the morning
    const day = n => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 0, at).getTime();
    return [day(-1), day(1)].find(s => Math.abs(s - now) < 180 * MIN) ?? day(0); // near midnight it can be on the other side
  }
}

function when(start, now) {
  if (start === undefined) return 'Alert on your computer';
  const left = start - now, clock = new Date(start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return left > 0 ? `${clock}, in ${Math.ceil(left / MIN)} min` : left > -MIN ? `${clock}, starting now` : `Started ${Math.floor(-left / MIN)} min ago`;
}

export function createMeetings(now = Date.now) {
  const known = new Map(); // by start and title, so a repeating meeting is a new one every time
  let readAt = 0, call = null, inCallAt = -Infinity, callReadAt = -Infinity;
  const fold = title => title.trim().toLowerCase();
  function get(title, start) {
    const name = fold(title), id = `${start} ${name}`; if (!known.has(id)) known.set(id, { id, name, title: title.trim() || 'Meeting', start, alerts: new Set(), cleared: 0 });
    return known.get(id);
  }
  // Stage 1 is coming up and 2 is starting. `cleared` is the last stage you cleared. An alert with no time stays at 1 and is never over.
  const stage = (m, t) => t >= m.start - SOON ? 2 : 1, over = (m, t) => t >= m.start + LATE, clear = (m, to) => { m.cleared = Math.max(m.cleared, to); };
  // Every meeting to tell you about, cleared or not. The earliest is first, so one that is starting comes before one that is coming up.
  const due = t => [...known.values()].filter(m => !m.gone && !over(m, t) && (m.alerted || m.people && t >= m.start - EARLY)).sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
  // The meeting an alert on the Mac is about: the one it was about before, or an event with its title, or one of its own.
  function about({ id, title, text }, t) {
    const all = [...known.values()], start = startOf(text, t), events = all.filter(m => m.listed && !m.gone && !over(m, t) && m.name === fold(title)).sort((a, b) => a.start - b.start);
    return all.find(m => m.start && m.alerts.has(id)) ?? events.find(m => m.start === start) ?? events[0] ?? get(title, start);
  }

  return {
    // The helper's answer: calendar events, and the alerts on the Mac's screen or null when that is not known.
    read({ events = [], alerts, stacked }) {
      const t = now();
      for (const m of known.values()) { m.gone = m.listed; m.people = false; } // an event that is no longer listed was cancelled or moved
      for (const e of events) { const m = get(e.title, e.start); m.listed = true; m.gone = false; m.people ||= e.people; }
      if (alerts) {
        const on = new Set(alerts.map(a => { const m = about(a, t); if (a.id) m.alerts.add(a.id); m.alerted = true; m.stays ||= a.stays; return m; }));
        for (const m of known.values()) {
          if (on.has(m)) m.on = true;
          else if (m.on && !stacked) { if (m.stays) clear(m, stage(m, readAt)); m.on = m.stays = false; } // closed on the Mac, at the stage it was last seen in. Banners leave by themselves
        }
        readAt = t;
      }
      for (const m of known.values()) if (!m.on && !(t < m.start + DAY)) known.delete(m.id);
    },
    clear({ id, starting }) { if (known.has(id)) clear(known.get(id), starting ? 2 : 1); }, // takes what the page showed, so a tap as the meeting starts never clears more than you saw
    // Joining a call clears the alert for the meeting it is most likely for, and any that starts with it. True if there was one.
    // Earlier than three minutes before, it may be another call, so the meeting still tells you when it starts.
    // A call you were already in is not news, and neither is one that blinks out for a moment, as call detection can.
    call(app) {
      const t = now(), joined = app && app !== call && t - callReadAt < BLINK; callReadAt = t;
      if (app) { call = app; inCallAt = t; } else if (t - inCallAt >= BLINK) call = null;
      const near = joined ? due(t).filter(m => t >= m.start - EARLY) : [];
      for (const m of near) if (m.start === near[0].start) clear(m, t >= m.start - JOINING ? 2 : 1);
      return near.length > 0;
    },
    current() {
      const t = now(), m = due(t).find(m => m.cleared < stage(m, t));
      return m ? { id: m.id, title: m.title, when: when(m.start, t), starting: stage(m, t) === 2 } : null;
    },
  };
}
