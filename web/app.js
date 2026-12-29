// Written for the Car Thing's Chromium 69: no optional chaining or nullish operators here.
(() => {
  const key = location.hash.slice(1), $ = id => document.getElementById(id), all = q => [...document.querySelectorAll(q)];
  const page = document.documentElement.dataset; // page.theme is the color scheme on screen
  const DESK = ['light', 'camera', 'settings'], THEMES = all('#schemes button').map(b => b.dataset.theme);
  let s = null, at = 'sessions', trail = [], desk = 'light', source = 'computer', pick = null, direct = false, touched = 0, lost = false; // s: the Mac's latest state. lost: nothing has been heard from it for a while. source: whose music. direct: Settings was opened by the fifth button, not from Desk. touched: last use

  // ---------- small helpers
  const el = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });
  const glyph = name => { const g = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); g.appendChild(document.createElementNS(g.namespaceURI, 'use')).setAttribute('href', '#i-' + name); return g; };
  const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  // A button with an icon keeps its words for screen readers, and touch.js reads them to notice that its job changed.
  const word = (id, t) => text(id + 'word', t), icon = (id, name) => { const u = $(id + 'icon'); if (u.getAttribute('href') !== '#i-' + name) u.setAttribute('href', '#i-' + name); };
  const mark = (e, c) => { if (e.className !== c) e.className = c; }, cls = (id, c) => mark($(id), c);
  const show = (id, yes) => { $(id).style.display = yes ? '' : 'none'; };
  const light = (name, now) => all(`button[data-${name}]`).forEach(b => mark(b, b.dataset[name] === now ? 'on' : ''));
  const onTap = (q, job) => all(q).forEach(b => { b.onclick = () => job(b.dataset); });
  const limit = (n, count) => Math.max(0, Math.min(count - 1, n));
  let noteTimer;
  function note(t) { text('note', t); cls('note', 'on'); clearTimeout(noteTimer); noteTimer = setTimeout(() => cls('note', ''), 3500); }
  function act(o, fail = 'That did not work.') {
    return fetch('/do', { method: 'POST', headers: { 'x-key': key }, body: JSON.stringify(o) }).then(r => r.json())
      .then(r => { if (!r.ok) note(r.message || fail); return r.ok; }).catch(() => note('The computer is not responding.'));
  }
  const setting = (name, value) => act({ do: 'setting', name, value });
  const lamp = o => act({ do: 'light', ...o }, 'The lamp did not respond.');
  const webcam = (name, o) => act({ do: 'camera', name, ...o }, 'The webcam did not respond.');

  // ---------- the dial, filled from the bottom up, the way the knob's left edge travels when turned clockwise
  const ticks = Array.from({ length: 33 }, (_, i) => {
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'rect'), shape = { x: 492.5, y: 208.5, width: 33, height: 7, rx: 3.5, transform: `rotate(${118 + (124 * i) / 32} 300 212)` };
    Object.keys(shape).forEach(k => t.setAttribute(k, shape[k])); return $('ticks').appendChild(t);
  });
  function dial(part, value, what, look = '') {
    const lit = part ? Math.max(1, Math.round(part * ticks.length)) : 0;
    ticks.forEach((t, i) => t.setAttribute('class', i < lit ? 'lit' : ''));
    text('value', String(value)); text('what', what); cls('dial', look);
  }

  // ---------- moving between screens. The trail remembers where you came from, for the back button.
  function open(name, byCorner = false) {
    if (name !== at) source = 'computer'; // Music always opens on this computer
    at = name; pick = null; direct = byCorner; if (name === 'light' || name === 'camera') desk = name;
    if (name === 'sessions') { sel = {}; hideAlert(); }
    act({ do: 'screen', name }); draw();
  }
  function go(name, byCorner) { if (name !== at) trail = [...trail.slice(-19), at]; open(name, byCorner); }
  function back() { if (pick) { pick = null; draw(); } else open(trail.pop() || 'sessions'); }
  function button(tab) { // the four top buttons
    if (tab === 'desk') return go(DESK.includes(at) && !pick && !direct ? DESK[(DESK.indexOf(at) + 1) % 3] : desk); // the same button again moves to the next Desk page
    if (tab === 'music' && at === 'music' && !pick) source = source === 'computer' ? 'spotify' : 'computer'; // and to the other player
    if (tab === 'sessions' && s && s.sessions.some(x => x.fresh)) { act({ do: 'clear' }); hideAlert(); }
    go(tab);
  }

  // ---------- calls
  // Joining a call opens its controls, once. Moving to another screen afterward is up to you. Call detection can blink,
  // so the same app dropping out for under ten seconds is still the same call.
  // The buttons change job at that moment, so call presses are ignored for a second. Otherwise a tap meant for
  // something else could unmute you.
  let callApp, lastApp, leftAt = 0, callChanged = 0, leaveTimer; // callApp is undefined until the first state arrives
  const call = () => callApp ? s[callApp] : null, tooSoon = () => touched - callChanged < 1000; // by when the finger landed, not when it lifts
  function watchCall() {
    const was = callApp, app = s.zoom.inCall ? 'zoom' : s.teams.inCall ? 'teams' : null; if (app === was) return;
    callApp = app; if (app || was) callChanged = Date.now();
    if (!app) { if (was) { leftAt = Date.now(); setTimeout(draw, 10050); } return; }
    if (app !== lastApp || Date.now() - leftAt > 10000) go('calls');
    lastApp = app;
  }
  function pressCall(what) {
    if (tooSoon()) return note('Your call just started. Press again.');
    act({ do: 'call', what }, 'The call app did not confirm that. Check the call window.');
  }
  const mic = () => call() ? pressCall('mic') : note('You are not in a call.');
  function corner() { // the fifth top button does what the label under it says
    if (tooSoon()) note(call() ? 'That button is your mic now.' : 'That button is Settings now.'); else if (call()) mic(); else go('settings', true);
  }

  // ---------- color scheme: painted here at once, saved a moment later
  let themeTimer, themeUntil = 0;
  function paint(t) { page.theme = t; themeUntil = Date.now() + 1200; setTimeout(draw, 1250); clearTimeout(themeTimer); themeTimer = setTimeout(() => setting('theme', t), 200); draw(); }

  // ---------- lists
  // The browser scrolls them by finger. This only keeps updates from pulling a list away while a finger is on it.
  let finger = false, settleAt = 0, laterTimer;
  const scrolling = () => finger || Date.now() < settleAt;
  function settle() { settleAt = Date.now() + 300; clearTimeout(laterTimer); laterTimer = setTimeout(draw, 350); }
  ['rows', 'choices'].forEach(id => {
    const listen = (name, job) => $(id).addEventListener(name, job, { passive: true }), lift = () => { finger = false; settle(); };
    listen('touchstart', () => { finger = true; }); listen('touchend', lift); listen('touchcancel', lift);
    listen('scroll', () => { if (scrolling()) { touched = Date.now(); if (id === 'rows') sel.picked = true; settle(); } });
  });
  // Rebuilds a list, where it was, only when it says something new. A turn of the knob just moves the highlight, and `follow` keeps that in view.
  function fill(box, list, make, on, follow) {
    const news = JSON.stringify(list), was = box.querySelector('.on');
    if (news !== box.news) { const top = box.scrollTop; box.news = news; box.textContent = ''; box.append(...list.map(make)); box.scrollTop = top; }
    const now = box.children[on]; if (now !== was) { if (was) was.classList.remove('on'); if (now) now.classList.add('on'); }
    if (now && follow) now.scrollIntoView({ block: 'nearest' });
  }
  function row(parts, look, job) { const b = el('button'); b.append(...parts); b.className = look; b.onclick = job; return b; }
  // The next row for a knob turn. If a finger scrolled the selection out of sight, start from what is on screen.
  function step(box, from, n) {
    const v = box.getBoundingClientRect(), spots = [...box.children].map(k => k.getBoundingClientRect()), r = spots[from];
    const whole = spots.map((p, i) => p.top >= v.top - 2 && p.bottom <= v.bottom + 2 ? i : -1).filter(i => i >= 0);
    return !whole.length || (r && r.bottom > v.top + 10 && r.top < v.bottom - 10) ? from + n : n > 0 ? whole[0] : whole.pop();
  }

  // ---------- choosing from a list
  const KINDS = {
    mic: { list: () => s.devices.mics, title: 'Choose a microphone', none: 'No microphone found' },
    camera: { list: () => s.devices.cameras, title: 'Choose a camera', none: 'No camera found' },
    playlist: { list: () => s.spotify.playlists, title: 'Play a playlist', none: 'No playlists found', spotify: true },
    device: { list: () => s.spotify.devices, title: 'Play on', none: 'Open Spotify on a device first', spotify: true },
  };
  function openPicker(kind) {
    const mine = pick = { ...KINDS[kind], kind, loading: KINDS[kind].spotify }; pick.at = Math.max(0, pick.list().findIndex(d => d.current));
    if (pick.loading) act({ do: 'spotify', what: 'lists' }).then(() => { mine.loading = false; draw(); });
    draw();
  }
  function choose(i) {
    const { kind, spotify, list } = pick, d = list()[i]; pick = null; draw(); if (!d) return;
    if (spotify) act({ do: 'spotify', what: kind, id: d.id }); else act({ do: 'use', kind, id: d.id }, `Could not switch to ${d.name}. Check the call window.`);
  }
  function drawPicker() {
    const list = pick.list(), n = list.length; pick.at = limit(pick.at, n); text('pickname', n ? pick.title : pick.loading ? 'Loading' : pick.none);
    if (!scrolling()) { fill($('choices'), list, (d, i) => row([el('b', d.name), ...(d.current ? [el('small', 'In use')] : [])], '', () => choose(i)), pick.at, pick.shown !== pick.at); pick.shown = pick.at; }
    dial(n && (pick.at + 1) / n, n ? pick.at + 1 : '--', 'of ' + n);
  }

  // ---------- sessions: the list, and an alert on other screens when a new one needs you
  let sel = {}, openedAt = 0, known = null, alertId = null, alertTimer; // sel: the selected row's id and place, and whether you picked it
  const count = f => s.sessions.filter(f).length, asks = x => x.status === 'waiting' && !x.reviewed, done = x => x.status === 'finished'; // asks: waiting for you, and you have not looked yet
  function openSession(id) {
    const x = s.sessions.find(x => x.id === id); if (!x || touched - openedAt < 600) return; openedAt = Date.now(); // a second quick press would open whatever moved into its place
    act({ do: 'session', id }, 'Could not open that session.').then(ok => { if (ok) note(`Opened in ${x.app} on your computer.`); });
  }
  function select(i) { sel.at = limit(i, s.sessions.length); sel.id = s.sessions.length ? s.sessions[sel.at].id : null; }
  function drawSessions() {
    const l = s.sessions, using = sel.picked && Date.now() - touched < 15000, here = l.findIndex(x => x.id === sel.id), first = l.findIndex(asks);
    select(using ? (here >= 0 ? here : sel.at) : first >= 0 ? first : l.findIndex(done)); // follow your pick while you use it, else sit on whatever needs you, so a press opens it
    light('sort', s.settings.sort); $('clear').style.display = l.length ? 'none' : 'block'; show('rows', l.length); show('sorts', l.length); if (scrolling()) return;
    fill($('rows'), l, x => {
      // The mark already says finished, working, or reviewed, so only a question is spelled out.
      const why = `${x.reason}, ${x.ago}`, brief = x.status === 'waiting' ? why : x.status === 'working' ? 'Working' : x.ago, b = row([el('b', x.title), el('small', brief), ...(x.icon ? [glyph(x.icon)] : []), el('i')], `${x.app.toLowerCase()} ${x.status}${x.reviewed ? ' seen' : ''}${x.icon ? ' tagged' : ''}`, () => openSession(x.id));
      b.lastChild.style.animationDelay = -(Date.now() % 2400) + 'ms'; // any change rebuilds the list, so the blink follows the clock instead of starting over. 2400 is its length in style.css
      b.setAttribute('aria-label', `${x.app}, ${x.title}, ${why}${{ pr: ', open pull request', branch: ', branch with no pull request' }[x.icon] || ''}`); return b;
    }, sel.at, !using || sel.shown !== sel.id);
    sel.shown = sel.id;
  }
  function hideAlert() { alertId = null; clearTimeout(alertTimer); cls('alert', ''); }
  function watchSessions() { // only urgent ones interrupt
    const urgent = s.sessions.filter(x => x.status === 'waiting' && x.fresh), news = known && urgent.find(x => !known.includes(x.id)); known = urgent.map(x => x.id);
    if (alertId && !known.includes(alertId)) hideAlert();
    if (!news || at === 'sessions') return;
    alertId = news.id; text('alerttitle', news.title); text('alertwhy', news.reason); cls('alert', 'on ' + news.app.toLowerCase());
    clearTimeout(alertTimer); alertTimer = setTimeout(hideAlert, 12000);
  }

  // ---------- meetings
  // One that is starting covers the screen, except in a call or just after, since call detection can blink. Then the knob and the back button only clear it.
  // A press that landed before the card came up, grew, or changed was meant for something else, so it clears nothing.
  let card = '', cardAt = 0;
  const covered = () => s.meeting && s.meeting.starting && !call() && Date.now() - leftAt > 10000, clearMeeting = () => { if (touched - cardAt > 700) act({ do: 'meeting', id: s.meeting.id }); };
  function drawMeeting() {
    const m = s.meeting, now = m ? [m.id, m.starting, covered()].join() : ''; if (now !== card) { card = now; cardAt = Date.now(); }
    mark(document.body, m ? 'meeting' : ''); cls('meeting', m ? `on${m.starting ? ' now' : ''}${covered() ? ' big' : ''}` : ''); if (!m) return;
    text('meetingtitle', m.title); text('meetingwhen', m.when);
  }

  // ---------- drawing
  let dragging = null; // the slider under a finger, so updates leave it alone
  const has = c => c && !c.error && c.value !== undefined, inUse = list => (list.find(d => d.current) || {}).name;
  const onSpotify = () => at === 'music' && source === 'spotify', playing = () => onSpotify() ? s.spotify.playing : s.media.playing;

  function drawFrame() {
    if (Date.now() > themeUntil) page.theme = s.theme;
    all('section').forEach(e => mark(e, e.id === (pick ? 'picker' : at) ? 'on' : ''));
    light('tab', direct ? '' : DESK.includes(at) ? 'desk' : at); cls('back', pick || trail.length || at !== 'sessions' ? 'on' : '');
    const urgent = count(x => x.fresh && x.status === 'waiting'), ended = count(x => x.fresh && done(x)); text('dot', String(urgent || ended || '')); cls('dot', urgent ? 'urgent' : ended ? 'done' : '');
    const c = call(), wait = micWait(); icon('corner', !c ? 'gear' : c.muted && !wait ? 'mute' : 'mic'); word('corner', !c ? 'Settings' : wait || (c.muted ? 'Mic muted' : 'Mic live')); cls('corner', !c ? (direct ? 'on' : '') : wait ? 'wait' : c.muted ? 'muted' : 'live');
  }
  const micWait = () => call() && s.pending.mic && (call().muted ? 'Unmuting' : 'Muting');
  const HELP = { // the first thing that needs fixing
    trust: 'Turn on System & App Protection Override for DeskThing in System Settings, Privacy & Security, to use the call buttons.',
    denied: 'Turn on Calendars for DeskThing in System Settings, Privacy & Security, to get meeting alerts.',
    missing: 'Add your work calendar in System Settings, Internet Accounts, to get meeting alerts.',
    ok: '',
  };
  function drawCalls() {
    const c = call(), wait = s.pending, zoom = s.zoom.inCall, micwait = micWait();
    text('callname', !c ? 'No call right now' : callApp === 'zoom' ? 'Zoom call' : 'Teams call'); show('incall', c); show('nocall', !c);
    text('callhelp', HELP[s.trusted ? s.calendar : 'trust']); show('callhelp', $('callhelp').textContent);
    if (c) {
      icon('mic', c.muted && !micwait ? 'mute' : 'mic'); word('mic', micwait || (c.muted ? 'Muted' : 'Mic is live')); cls('mic', micwait ? 'wait' : c.muted ? 'muted' : '');
      icon('cam', c.camera === false ? 'novideo' : 'video'); word('cam', c.camera === undefined ? 'Camera' : wait.cam ? (c.camera ? 'Stopping' : 'Starting') : c.camera ? 'Stop camera' : 'Start camera'); cls('cam', wait.cam ? 'wait' : c.camera === false ? 'off' : '');
      word('hand', c.hand ? 'Lower hand' : 'Raise hand'); cls('hand', wait.hand ? 'wait' : c.hand ? 'up' : '');
    }
    text('micname', wait.usemic ? 'Switching' : inUse(s.devices.mics) || 'None');
    const cameras = s.devices.cameras; $('pickcamera').disabled = !zoom || !cameras.length; text('cameraname', wait.usecamera ? 'Switching' : !zoom ? 'In Zoom calls only' : cameras.length ? inUse(cameras) || 'Off' : 'Choose it in Zoom'); // Windows lists none
  }
  function drawMusic() {
    const spotify = onSpotify(), sp = s.spotify, off = spotify && !sp.connected, t = (spotify ? sp.track : s.media) || {}, url = (path, v) => `url("/${path}?v=${encodeURIComponent(v)}&k=${encodeURIComponent(key)}")`;
    light('source', source); show('art', t.title); text('title', off ? 'Spotify is not connected' : t.title || 'Nothing playing');
    text('artist', (!off && t.title && t.artist) || '');
    text('source', spotify ? sp.problem || (t.title ? 'Spotify' + (sp.device ? ' on ' + sp.device.name : '') : '') : (t.title && t.app) || '');
    $('art').style.backgroundImage = !t.art ? '' : spotify ? url('cover', t.uri) : url('art', t.art);
    icon('play', playing() ? 'pause' : 'play'); word('play', playing() ? 'Pause' : 'Play'); show('transport', !off); show('more', !off); show('connect', off);
    show('speaker', !spotify); icon('speaker', s.output.muted ? 'silent' : 'volume'); word('speaker', s.output.muted ? 'Muted' : 'Mute'); cls('speaker', s.output.muted ? 'muted' : '');
    ['like', 'playlists', 'players'].forEach(id => show(id, spotify)); $('like').disabled = !t.title; icon('like', t.liked ? 'liked' : 'like'); word('like', t.liked ? 'Liked' : 'Like'); cls('like', t.liked ? 'set' : '');
  }
  function drawLight() {
    const l = s.litra;
    $('lamp').disabled = $('warmth').disabled = !l.connected; text('lamp', !l.connected ? 'Lamp not plugged in' : l.on ? 'Lamp is on' : 'Turn lamp on'); cls('lamp', l.on ? 'lit' : '');
    $('lamp').style.background = !l.on ? '' : l.temperature < 4030 ? '#ffc885' : l.temperature < 5550 ? '#fff0d8' : '#dbe8ff'; // the color of the light itself
    if (l.connected && dragging !== 'warmth') $('warmth').value = l.temperature; text('warmthname', l.connected ? `Warmth, ${l.temperature} K` : 'Warmth');
  }
  function drawCamera() {
    const cam = s.camera;
    [['autofocus', 'Autofocus'], ['autowhite', 'Auto color']].forEach(([id, name]) => { const on = has(cam[id]); $(id).disabled = !on; text(id, name + (on ? (cam[id].value ? ' is on' : ' is off') : '')); cls(id, on && cam[id].value ? 'set' : ''); });
    [['cambright', cam.brightness, 'Picture brightness'], ['camcontrast', cam.contrast, 'Contrast']].forEach(([id, c, name]) => {
      $(id).disabled = !has(c); if (has(c) && dragging !== id) Object.assign($(id), { min: c.min, max: c.max, value: c.value }); text(id + 'name', has(c) ? name : name + ' is not available');
    });
  }
  function drawSettings() { light('mode', s.settings.mode); light('theme', page.theme); }
  // Spotify on another speaker: the knob controls that speaker.
  const away = () => onSpotify() && s.spotify.track && s.spotify.playing && s.spotify.device && !s.spotify.device.computer;
  function drawDial() {
    const l = s.litra, z = s.camera.zoom, theme = THEMES.indexOf(page.theme) + 1, c = call();
    if (at === 'sessions') { // the same order as the list
      const need = count(asks), ended = count(done), later = count(x => x.status === 'waiting');
      return dial(need || ended || later ? 1 : 0, need || ended || later, need ? (need === 1 ? 'needs you' : 'need you') : ended ? 'finished' : later ? 'still waiting' : 'All clear', need ? 'alert' : 'idle');
    }
    if (at === 'settings') return dial(theme / THEMES.length, theme, 'of ' + THEMES.length);
    if (at === 'light') { const b = (l.brightness - 20) / 230; return dial(l.connected && b, l.connected ? Math.round(b * 100) : '--', 'Brightness', l.on ? '' : 'idle'); }
    if (at === 'camera') return dial(has(z) && (z.value - z.min) / (z.max - z.min), has(z) ? (z.value / 100).toFixed(1) + 'x' : '--', 'Zoom');
    const far = away(), v = far ? s.spotify.device.volume : s.output.volume, hush = !far && s.output.muted, known = typeof v === 'number';
    dial(known && v / 100, known ? v : '--', hush ? 'Sound muted' : far ? 'Spotify volume' : 'Volume', hush ? 'idle' : '');
  }
  const DRAW = { sessions: drawSessions, calls: drawCalls, music: drawMusic, light: drawLight, camera: drawCamera, settings: drawSettings };
  function draw() { if (!s) return; drawFrame(); drawMeeting(); if (pick) drawPicker(); else { DRAW[at](); drawDial(); } } // only the screen you are on

  // ---------- the knob and buttons
  const connect = () => act({ do: 'spotify', what: 'connect' }).then(ok => { if (ok) note('Finish connecting Spotify on your computer.'); });
  const media = key => act({ do: 'media', key, on: onSpotify() ? 'spotify' : undefined });
  const PRESS = { sessions: () => { openSession(sel.id); sel.picked = false; }, calls: mic, music: () => onSpotify() && !s.spotify.connected ? connect() : media('play'), light: () => lamp({ on: !s.litra.on }), camera: () => webcam('zoom', { value: 100 }), settings: back };
  const TURN = { light: n => lamp({ step: n * 8 }), camera: n => webcam('zoom', { step: n * 10 }) }, volume = n => act({ do: 'volume', step: n * 2, on: away() ? 'spotify' : undefined }, 'This speaker has no volume control.');
  let turned = 0, turnTimer = null; // turns arrive in bursts, so add them up and send at most one change every 60 ms
  function turn(n) {
    finger = false; settleAt = 0; // the knob takes over from a finger at once
    if (pick) { pick.at = step($('choices'), pick.at, n); return drawPicker(); }
    if (at === 'sessions') { select(step($('rows'), sel.at, n)); sel.picked = true; return drawSessions(); }
    if (at === 'settings') { const t = THEMES[THEMES.indexOf(page.theme) + n]; if (t) paint(t); return; }
    turned += n; if (turnTimer) return;
    turnTimer = setTimeout(() => { const t = turned; turned = 0; turnTimer = null; if (t) (TURN[at] || volume)(t); }, 60);
  }
  const KEYS = { 1: () => button('sessions'), 2: () => button('calls'), 3: () => button('music'), 4: () => button('desk'), m: corner, Enter: () => covered() ? clearMeeting() : pick ? choose(pick.at) : PRESS[at](), Escape: () => covered() ? clearMeeting() : back() };
  addEventListener('wheel', e => { e.preventDefault(); const d = e.deltaX || e.deltaY; if (d && s && !lost) turn(Math.sign(d)); }, { passive: false });
  addEventListener('keydown', e => { const job = KEYS[e.key]; if (!job || !s) return; e.preventDefault(); if (!e.repeat && !lost) job(); }); // a held key must not reach the browser either, which would press whatever has focus
  addEventListener('contextmenu', e => e.preventDefault());
  // any use counts as activity. After two quiet minutes outside a call, go back to sessions.
  ['keydown', 'wheel', 'mousedown', 'touchstart'].forEach(n => addEventListener(n, () => { touched = Date.now(); }, { capture: true, passive: true }));
  setInterval(() => { if (s && at !== 'sessions' && !call() && Date.now() - touched > 120000) { trail = []; open('sessions'); } }, 5000);

  // ---------- touch
  onTap('[data-tab]', d => button(d.tab)); onTap('[data-desk]', d => go(d.desk)); onTap('#corner', corner); onTap('#back', back);
  onTap('[data-call]', d => pressCall(d.call)); onTap('[data-pick]', d => openPicker(d.pick)); onTap('[data-open]', d => act({ do: 'open', app: d.open })); onTap('[data-media]', d => media(d.media));
  onTap('#schemes button', d => paint(d.theme)); onTap('[data-mode]', d => { themeUntil = 0; clearTimeout(themeTimer); setting('mode', d.mode); }); onTap('[data-sort]', d => { sel = {}; setting('sort', d.sort); });
  onTap('#alert', () => { const id = alertId; hideAlert(); openSession(id); }); onTap('#meeting', clearMeeting); onTap('[data-source]', d => { source = d.source; draw(); });
  onTap('#leave', () => { // two taps, so a brush of the screen never drops a call
    const sure = $('leave').className === 'sure', say = (short, long) => { $('leave').dataset.word = short; word('leave', long); }, reset = () => { cls('leave', ''); say('Leave', 'Leave'); }; clearTimeout(leaveTimer);
    if (sure) { reset(); pressCall('leave'); } else { cls('leave', 'sure'); say('Tap again', 'Tap again to leave'); leaveTimer = setTimeout(reset, 3000); }
  });
  onTap('#like', () => act({ do: 'spotify', what: 'like' })); onTap('#connect', connect);
  onTap('#speaker', () => act({ do: 'mute' }, 'This speaker cannot be muted.')); onTap('#lamp', PRESS.light);
  ['autofocus', 'autowhite'].forEach(n => onTap('#' + n, () => webcam(n, { value: s.camera[n].value ? 0 : 1 })));
  const slide = (id, send) => { let timer = null; $(id).oninput = () => { dragging = id; timer = timer || setTimeout(() => { timer = null; send(Number($(id).value)); }, 80); }; $(id).onchange = () => setTimeout(() => { dragging = null; }, 600); };
  slide('warmth', temperature => lamp({ temperature })); slide('cambright', value => webcam('brightness', { value })); slide('camcontrast', value => webcam('contrast', { value }));

  // The computer is heard from every 5 seconds. After 15 of silence the connection is dead, even if the browser has not noticed.
  // Then the screen is covered, because buttons that do nothing look like working ones, and a new connection is tried until one answers.
  let es, heardAt;
  function listen() {
    if (es) es.close(); heardAt = Date.now(); es = new EventSource('/events?k=' + encodeURIComponent(key));
    es.addEventListener('beat', () => { heardAt = Date.now(); });
    es.onmessage = e => { heardAt = Date.now(); s = JSON.parse(e.data); lost = false; show('boot', false); watchSessions(); watchCall(); draw(); };
    es.onopen = () => act({ do: 'screen', name: at }); // again after every reconnect, so what this screen shows keeps being read
    es.onerror = () => { if (!lost) note('Waiting for the computer.'); }; // once lost, the cover says it
  }
  setInterval(() => { if (Date.now() - heardAt > 15000) { lost = true; cls('note', ''); text('bootword', 'Waiting for the computer'); show('boot', true); listen(); } }, 5000);
  listen();
  open('sessions');
})();
