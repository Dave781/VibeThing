// Written for the Car Thing's Chromium 69: no optional chaining or nullish operators here.
(() => {
  const key = location.hash.slice(1), $ = id => document.getElementById(id), all = q => [...document.querySelectorAll(q)];
  const page = document.documentElement.dataset; // page.theme is the color scheme on screen
  const SCREENS = ['sessions', 'calls', 'music', 'light', 'camera', 'settings'], DESK = ['light', 'camera', 'settings'], THEMES = all('#schemes button').map(b => b.dataset.theme);
  let s = null, at = 'sessions', trail = [], desk = 'light', pick = null, direct = false, touched = 0; // s: the Mac's latest state. direct: Settings was opened by the fifth button, not from Desk. touched: last use

  // ---------- small helpers
  const el = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });
  const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  const cls = (id, c) => { if ($(id).className !== c) $(id).className = c; };
  const show = (id, yes) => { $(id).style.display = yes ? '' : 'none'; };
  const light = (q, on) => all(q).forEach(b => { b.className = on(b.dataset) ? 'on' : ''; });
  const onTap = (q, job) => all(q).forEach(b => { b.onclick = () => job(b.dataset); });
  const limit = (n, count) => Math.max(0, Math.min(count - 1, n));
  let noteTimer;
  function note(t) { text('note', t); cls('note', 'on'); clearTimeout(noteTimer); noteTimer = setTimeout(() => cls('note', ''), 3500); }
  function act(o, fail = 'That did not work.') {
    return fetch('/do', { method: 'POST', headers: { 'x-key': key }, body: JSON.stringify(o) }).then(r => r.json())
      .then(r => { if (!r.ok) note(r.message || fail); return r.ok; }).catch(() => note('The computer is not responding.'));
  }
  const setting = (name, value) => act({ do: 'setting', name, value });
  const lamp = o => act({ do: 'light', ...o }, 'The light did not respond.');
  const webcam = (name, o) => act({ do: 'camera', name, ...o }, 'The webcam did not respond.');

  // ---------- the dial, filled from the bottom up, the way the knob's left edge travels when turned clockwise
  const ticks = Array.from({ length: 33 }, (_, i) => {
    const a = (Math.PI / 180) * (118 + (124 * i) / 32), line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    [196, 222].forEach((r, n) => { line.setAttribute(`x${n + 1}`, 300 + r * Math.cos(a)); line.setAttribute(`y${n + 1}`, 212 + r * Math.sin(a)); });
    return $('ticks').appendChild(line);
  });
  function dial(part, value, what, press, look = '') {
    const lit = part ? Math.max(1, Math.round(part * ticks.length)) : 0;
    ticks.forEach((t, i) => t.setAttribute('class', i < lit ? 'lit' : ''));
    text('value', String(value)); text('what', what); text('press', press); cls('dial', look);
  }

  // ---------- moving between screens. The trail remembers where you came from, for the back button.
  function open(name, byCorner = false) {
    at = name; pick = null; direct = byCorner; if (name === 'light' || name === 'camera') desk = name;
    if (name === 'sessions') { sel = {}; hideAlert(); }
    act({ do: 'screen', name }); draw();
  }
  function go(name, byCorner) { if (name !== at) trail = [...trail.slice(-19), at]; open(name, byCorner); }
  function back() { if (pick) { pick = null; draw(); } else open(trail.pop() || 'sessions'); }
  function button(tab) { // the four top buttons
    if (tab === 'desk') return go(DESK.includes(at) && !pick && !direct ? DESK[(DESK.indexOf(at) + 1) % 3] : desk); // the same button again moves to the next Desk page
    if (tab === 'sessions' && s && s.sessions.some(x => x.fresh)) { act({ do: 'clear' }); hideAlert(); }
    go(tab);
  }

  // ---------- calls
  // Joining a call opens its controls, once. Moving to another screen afterward is up to you. Call detection can blink,
  // so the same app dropping out for under ten seconds is still the same call.
  // The buttons change job at that moment, so call presses are ignored for a second. Otherwise a tap meant for
  // something else could unmute you.
  let callApp, lastApp, leftAt = 0, callChanged = 0, leaveTimer; // callApp is undefined until the first state arrives
  const call = () => callApp ? s[callApp] : null, tooSoon = () => Date.now() - callChanged < 1000;
  function watchCall() {
    const was = callApp, app = s.zoom.inCall ? 'zoom' : s.teams.inCall ? 'teams' : null; if (app === was) return;
    callApp = app; if (app || was) callChanged = Date.now();
    if (!app) { leftAt = Date.now(); return; }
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
  // Redraws a list where it was, and moves it only when the selection moved.
  function fill(box, rows, on, follow) {
    const top = box.scrollTop; box.textContent = ''; box.append(...rows); box.scrollTop = top; if (follow && rows[on]) rows[on].scrollIntoView({ block: 'nearest' });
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
    const drawn = JSON.stringify([list, pick.at]);
    if (drawn !== pick.drawn && !scrolling()) {
      fill($('choices'), list.map((d, i) => row([el('b', d.name), el('small', d.current ? 'In use' : '')], i === pick.at ? 'on' : '', () => choose(i))), pick.at, pick.shown !== pick.at);
      pick.drawn = drawn; pick.shown = pick.at;
    }
    dial(n && (pick.at + 1) / n, n ? pick.at + 1 : '--', 'of ' + n, n ? 'Press to select' : '');
  }

  // ---------- sessions: the list, and an alert on other screens when a new one needs you
  let sel = {}, rowsDrawn, known = null, alertId = null, alertTimer; // sel: the selected row's id and place, and whether you picked it
  const count = (status, fresh) => s.sessions.filter(x => x.status === status && (!fresh || x.fresh)).length;
  function openSession(id) {
    const x = s.sessions.find(x => x.id === id); if (!x) return;
    act({ do: 'session', id }, 'Could not open that session.').then(ok => { if (ok) note(`Opened in ${x.app} on your computer.`); });
  }
  function select(i) { sel.at = limit(i, s.sessions.length); sel.id = s.sessions.length ? s.sessions[sel.at].id : null; }
  function drawSessions() {
    const l = s.sessions, using = sel.picked && Date.now() - touched < 15000, here = l.findIndex(x => x.id === sel.id);
    select(using ? (here >= 0 ? here : sel.at) : l.findIndex(x => x.status === 'waiting')); // follow your pick while you use it, else sit on whatever needs you, so a press opens it
    $('clear').style.display = l.length ? 'none' : 'block'; show('rows', l.length); show('sorts', l.length);
    const drawn = JSON.stringify([l, sel.at]); if (drawn === rowsDrawn || scrolling()) return;
    fill($('rows'), l.map((x, i) => {
      const why = `${x.reason}, ${x.ago}${x.earlier ? `, and ${x.earlier} earlier` : ''}`, b = row([el('b', x.title), el('small', why), el('i')], `${x.app.toLowerCase()} ${x.status}${i === sel.at ? ' on' : ''}`, () => openSession(x.id));
      b.setAttribute('aria-label', `${x.app}, ${x.title}, ${why}`); return b;
    }), sel.at, !using || sel.shown !== sel.id);
    rowsDrawn = drawn; sel.shown = sel.id;
  }
  function hideAlert() { alertId = null; clearTimeout(alertTimer); cls('alert', ''); }
  function watchSessions() { // only urgent ones interrupt
    const urgent = s.sessions.filter(x => x.status === 'waiting' && x.fresh), news = known && urgent.find(x => !known.includes(x.id)); known = urgent.map(x => x.id);
    if (alertId && !known.includes(alertId)) hideAlert();
    if (!news || at === 'sessions') return;
    alertId = news.id; text('alerttitle', news.title); text('alertwhy', news.reason + '. Tap to open.'); cls('alert', 'on ' + news.app.toLowerCase());
    clearTimeout(alertTimer); alertTimer = setTimeout(hideAlert, 12000);
  }

  // ---------- drawing
  let dragging = null; // the slider under a finger, so updates leave it alone
  const has = c => c && !c.error && c.value !== undefined, inUse = list => (list.find(d => d.current) || {}).name;
  const spotifyTrack = () => s.spotify.connected && s.spotify.track, playing = () => spotifyTrack() ? s.spotify.playing : s.media.playing;

  function drawFrame() {
    if (Date.now() > themeUntil) page.theme = s.theme;
    SCREENS.concat('picker').forEach(n => cls(n, n === (pick ? 'picker' : at) ? 'on' : ''));
    const tab = direct ? '' : DESK.includes(at) ? 'desk' : at;
    light('[data-tab]', d => d.tab === tab); light('[data-desk]', d => d.desk === at); light('[data-mode]', d => d.mode === s.settings.mode); light('[data-sort]', d => d.sort === s.settings.sort); light('#schemes button', d => d.theme === page.theme);
    cls('back', pick || trail.length || at !== 'sessions' ? 'on' : '');
    const urgent = count('waiting', true), done = count('finished', true); text('dot', String(urgent || done || '')); cls('dot', urgent ? 'urgent' : done ? 'done' : '');
  }
  function drawCalls() {
    const c = call(), wait = s.pending, zoom = s.zoom.inCall, micwait = c && wait.mic && (c.muted ? 'Unmuting' : 'Muting');
    text('corner', !c ? 'Settings' : micwait || (c.muted ? 'Mic muted' : 'Mic live')); cls('corner', !c ? (direct ? 'on' : '') : micwait ? '' : c.muted ? 'muted' : 'live');
    text('callname', !c ? 'No call right now' : callApp === 'zoom' ? 'Zoom call' : 'Teams call'); show('incall', c); show('nocall', !c);
    text('callhelp', s.trusted ? 'Join a Zoom or Teams call on the computer and its controls appear here.' : 'Turn on Accessibility for this controller in System Settings, Privacy & Security, so it can press the call buttons.');
    if (c) {
      text('mic', micwait || (c.muted ? 'Muted' : 'Mic is live')); cls('mic', micwait ? 'wait' : c.muted ? 'muted' : '');
      text('cam', c.camera === undefined ? 'Camera' : wait.cam ? (c.camera ? 'Stopping' : 'Starting') : c.camera ? 'Stop camera' : 'Start camera'); cls('cam', c.camera === false ? 'off' : '');
      text('hand', c.hand ? 'Lower hand' : 'Raise hand'); cls('hand', c.hand ? 'up' : '');
    }
    text('micname', wait.usemic ? 'Switching' : inUse(s.devices.mics) || 'None');
    const cameras = s.devices.cameras; $('pickcamera').disabled = !zoom || !cameras.length; text('cameraname', wait.usecamera ? 'Switching' : !zoom ? 'In Zoom calls only' : cameras.length ? inUse(cameras) || 'Off' : 'Choose it in Zoom'); // Windows lists none
  }
  function drawMusic() { // Spotify when it is playing something, otherwise whatever macOS reports
    const sp = s.spotify, m = s.media, t = spotifyTrack(), url = (path, v) => `url("/${path}?v=${encodeURIComponent(v)}&k=${encodeURIComponent(key)}")`;
    text('title', (t || m).title || 'Nothing playing'); text('artist', t || m.title ? (t || m).artist || '' : sp.connected ? 'Pick a playlist to start.' : 'Start some music.');
    text('source', sp.problem || (t ? 'Spotify' + (sp.device ? ' on ' + sp.device.name : '') : (m.title && m.app) || ''));
    $('art').style.backgroundImage = t ? (t.art ? url('cover', t.uri) : '') : m.art ? url('art', m.art) : '';
    text('play', playing() ? 'Pause' : 'Play'); show('like', t); text('like', t && t.liked ? 'Liked' : 'Like'); cls('like', t && t.liked ? 'set' : '');
    show('playlists', sp.connected); show('players', sp.connected); show('connect', !sp.connected);
    text('speaker', s.output.muted ? 'Muted' : 'Mute'); cls('speaker', s.output.muted ? 'muted' : '');
  }
  function drawDesk() {
    const l = s.litra, cam = s.camera;
    $('lamp').disabled = $('warmth').disabled = !l.connected; text('lamp', !l.connected ? 'Light not plugged in' : l.on ? 'Light is on' : 'Turn light on'); cls('lamp', l.on ? 'lit' : '');
    $('lamp').style.background = !l.on ? '' : l.temperature < 4030 ? '#ffc885' : l.temperature < 5550 ? '#fff0d8' : '#dbe8ff'; // the color of the light itself
    if (l.connected && dragging !== 'warmth') $('warmth').value = l.temperature; text('warmthname', l.connected ? `Warmth, ${l.temperature} K` : 'Warmth');
    [['autofocus', 'Autofocus'], ['autowhite', 'Auto color']].forEach(([id, name]) => { const on = has(cam[id]); $(id).disabled = !on; text(id, name + (on ? (cam[id].value ? ' is on' : ' is off') : '')); cls(id, on && cam[id].value ? 'set' : ''); });
    [['cambright', cam.brightness, 'Picture brightness'], ['camcontrast', cam.contrast, 'Contrast']].forEach(([id, c, name]) => {
      $(id).disabled = !has(c); if (has(c) && dragging !== id) Object.assign($(id), { min: c.min, max: c.max, value: c.value }); text(id + 'name', has(c) ? name : name + ' is not available');
    });
  }
  // Music on another speaker: the knob controls that speaker.
  const away = () => at === 'music' && spotifyTrack() && s.spotify.playing && s.spotify.device && !s.spotify.device.computer;
  function drawDial() {
    const l = s.litra, z = s.camera.zoom, need = count('waiting'), done = count('finished'), theme = THEMES.indexOf(page.theme) + 1, c = call();
    if (at === 'sessions') return dial(need || done ? 1 : 0, need || done, need ? (need === 1 ? 'needs you' : 'need you') : done ? 'finished' : 'All clear', s.sessions.length ? 'Press to open' : '', need ? 'alert' : 'idle');
    if (at === 'settings') return dial(theme / THEMES.length, theme, 'of ' + THEMES.length, 'Press when done');
    if (at === 'light') { const b = (l.brightness - 20) / 230; return dial(l.connected && b, l.connected ? Math.round(b * 100) : '--', 'Brightness', l.on ? 'Press for off' : 'Press for on', l.on ? '' : 'idle'); }
    if (at === 'camera') return dial(has(z) && (z.value - z.min) / (z.max - z.min), has(z) ? (z.value / 100).toFixed(1) + 'x' : '--', 'Zoom', 'Press for 1.0x');
    const far = away(), v = far ? s.spotify.device.volume : s.output.volume, hush = !far && s.output.muted, known = typeof v === 'number';
    dial(known && v / 100, known ? v : '--', hush ? 'Speakers muted' : far ? 'Spotify volume' : 'Volume', at === 'calls' ? (!c ? '' : c.muted ? 'Press to unmute' : 'Press to mute mic') : playing() ? 'Press to pause' : 'Press to play', hush ? 'idle' : '');
  }
  function draw() { if (!s) return; drawFrame(); drawSessions(); drawCalls(); drawMusic(); drawDesk(); if (pick) drawPicker(); else drawDial(); }

  // ---------- the knob and buttons
  const PRESS = { sessions: () => openSession(sel.id), calls: mic, music: () => act({ do: 'media', key: 'play' }), light: () => lamp({ on: !s.litra.on }), camera: () => webcam('zoom', { value: 100 }), settings: back };
  const TURN = { light: n => lamp({ step: n * 8 }), camera: n => webcam('zoom', { step: n * 10 }) }, volume = n => act({ do: 'volume', step: n * 2 }, 'This speaker has no volume control.');
  let turned = 0, turnTimer = null; // turns arrive in bursts, so add them up and send at most one change every 60 ms
  function turn(n) {
    finger = false; settleAt = 0; // the knob takes over from a finger at once
    if (pick) { pick.at = step($('choices'), pick.at, n); return drawPicker(); }
    if (at === 'sessions') { select(step($('rows'), sel.at, n)); sel.picked = true; return drawSessions(); }
    if (at === 'settings') { const t = THEMES[THEMES.indexOf(page.theme) + n]; if (t) paint(t); return; }
    turned += n; if (turnTimer) return;
    turnTimer = setTimeout(() => { const t = turned; turned = 0; turnTimer = null; if (t) (TURN[at] || volume)(t); }, 60);
  }
  const KEYS = { 1: () => button('sessions'), 2: () => button('calls'), 3: () => button('music'), 4: () => button('desk'), m: corner, Enter: () => pick ? choose(pick.at) : PRESS[at](), Escape: back };
  addEventListener('wheel', e => { e.preventDefault(); const d = e.deltaX || e.deltaY; if (d && s) turn(Math.sign(d)); }, { passive: false });
  addEventListener('keydown', e => { const job = KEYS[e.key]; if (e.repeat || !job || !s) return; e.preventDefault(); job(); });
  addEventListener('contextmenu', e => e.preventDefault());
  // any use counts as activity. After two quiet minutes outside a call, go back to sessions.
  ['keydown', 'wheel', 'mousedown', 'touchstart'].forEach(n => addEventListener(n, () => { touched = Date.now(); }, { capture: true, passive: true }));
  setInterval(() => { if (s && at !== 'sessions' && !call() && Date.now() - touched > 120000) { trail = []; open('sessions'); } }, 5000);

  // ---------- touch
  onTap('[data-tab]', d => button(d.tab)); onTap('[data-desk]', d => go(d.desk)); onTap('#corner', corner); onTap('#back', back);
  onTap('[data-call]', d => pressCall(d.call)); onTap('[data-pick]', d => openPicker(d.pick)); onTap('[data-open]', d => act({ do: 'open', app: d.open })); onTap('[data-media]', d => act({ do: 'media', key: d.media }));
  onTap('#schemes button', d => paint(d.theme)); onTap('[data-mode]', d => { themeUntil = 0; clearTimeout(themeTimer); setting('mode', d.mode); }); onTap('[data-sort]', d => { sel = {}; setting('sort', d.sort); });
  onTap('#alert', () => { const id = alertId; hideAlert(); openSession(id); });
  onTap('#leave', () => { // two taps, so a brush of the screen never drops a call
    const sure = $('leave').className === 'sure', reset = () => { cls('leave', ''); text('leave', 'Leave'); }; clearTimeout(leaveTimer);
    if (sure) { reset(); pressCall('leave'); } else { cls('leave', 'sure'); text('leave', 'Tap again to leave'); leaveTimer = setTimeout(reset, 3000); }
  });
  onTap('#like', () => act({ do: 'spotify', what: 'like' })); onTap('#connect', () => act({ do: 'spotify', what: 'connect' }).then(ok => { if (ok) note('Finish connecting Spotify on your computer.'); }));
  onTap('#speaker', () => act({ do: 'mute' }, 'This speaker cannot be muted.')); onTap('#lamp', PRESS.light);
  ['autofocus', 'autowhite'].forEach(n => onTap('#' + n, () => webcam(n, { value: s.camera[n].value ? 0 : 1 })));
  const slide = (id, send) => { let timer = null; $(id).oninput = () => { dragging = id; timer = timer || setTimeout(() => { timer = null; send(Number($(id).value)); }, 80); }; $(id).onchange = () => setTimeout(() => { dragging = null; }, 600); };
  slide('warmth', temperature => lamp({ temperature })); slide('cambright', value => webcam('brightness', { value })); slide('camcontrast', value => webcam('contrast', { value }));

  const es = new EventSource('/events?k=' + encodeURIComponent(key));
  es.onmessage = e => { s = JSON.parse(e.data); watchSessions(); watchCall(); draw(); };
  es.onerror = () => note('Waiting for the computer.');
  open('sessions');
})();
