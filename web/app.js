// Written for the Car Thing's Chromium 69: no optional chaining or nullish operators here.
(function () {
  var key = location.hash.slice(1), $ = function (id) { return document.getElementById(id); }, all = function (q) { return [].slice.call(document.querySelectorAll(q)); };
  var SCREENS = ['sessions', 'calls', 'music', 'light', 'camera', 'settings'], at = 'sessions', trail = [], desk = 'light', pick = null, themeTimer, themeUntil = 0, sel = { id: null, at: 0 }, known = null, alertId = null, alertTimer, touched = 0, rowsDrawn = '', s = null, noteTimer, leaveTimer, dragging = null;
  var TICKS = 33, lines = [];
  for (var i = 0; i < TICKS; i++) { // filled from the bottom up, the way the knob's left edge travels when turned clockwise
    var a = (Math.PI / 180) * (180 - 62 + (124 * i) / (TICKS - 1)), l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', 300 + 196 * Math.cos(a)); l.setAttribute('y1', 212 + 196 * Math.sin(a)); l.setAttribute('x2', 300 + 222 * Math.cos(a)); l.setAttribute('y2', 212 + 222 * Math.sin(a));
    $('ticks').appendChild(l); lines.push(l);
  }
  function note(t) { $('note').textContent = t; $('note').className = 'on'; clearTimeout(noteTimer); noteTimer = setTimeout(function () { $('note').className = ''; }, 3500); }
  function act(o, fail) {
    return fetch('/do', { method: 'POST', headers: { 'x-key': key }, body: JSON.stringify(o) }).then(function (r) { return r.json(); })
      .then(function (r) { if (!r.ok) note(r.message || fail || 'That did not work.'); return r.ok; }).catch(function () { note('The Mac is not responding.'); });
  }
  function text(id, t) { if ($(id).textContent !== t) $(id).textContent = t; }
  function cls(id, c) { if ($(id).className !== c) $(id).className = c; }
  function has(c) { return c && !c.error && c.value !== undefined; }
  function call() { return s.zoom.inCall ? s.zoom : s.teams.inCall ? s.teams : null; }
  function dial(frac, value, what, press, look) {
    var lit = frac === null ? 0 : Math.max(frac > 0 ? 1 : 0, Math.round(frac * TICKS));
    for (var i = 0; i < TICKS; i++) lines[i].setAttribute('class', i < lit ? 'lit' : '');
    text('value', value); text('what', what); text('press', press); cls('dial', look || '');
  }
  // moving between screens. The trail remembers where you came from, for the back button.
  function open(name) { at = name; pick = null; if (name === 'light' || name === 'camera') desk = name; if (name === 'sessions') { sel = { id: null, at: 0 }; hideAlert(); } act({ do: 'screen', name: name }); draw(); }
  function go(name) { if (name !== at) { trail.push(at); if (trail.length > 20) trail.shift(); } open(name); }
  function goDesk() { var here = at === 'light' || at === 'camera'; go(here && !pick ? (at === 'light' ? 'camera' : 'light') : desk); } // the same button again switches between the two
  function back() { if (pick) { pick = null; draw(); } else open(trail.length ? trail.pop() : 'sessions'); }
  function button(n) { if (n === 0 && s && (fresh('waiting') || fresh('finished'))) { act({ do: 'clear' }); hideAlert(); } if (n === 3) goDesk(); else go(['sessions', 'calls', 'music'][n]); }
  // Joining a call opens its controls, once. Moving to another screen afterward is up to you. Call detection can blink,
  // so the same app dropping out for under ten seconds is still the same call.
  // The buttons change job at that moment, so call presses are ignored for a second. Otherwise a tap meant for
  // something else could unmute you.
  var cornerJob = null, cornerChanged = 0, callApp = null, lastApp = null, leftAt = 0;
  function watchCall() {
    var app = s.zoom.inCall ? 'zoom' : s.teams.inCall ? 'teams' : null, job = app ? 'mic' : 'settings', first = cornerJob === null;
    cornerJob = job; if (app === callApp) return; if (app || !first) cornerChanged = Date.now();
    if (!app) leftAt = Date.now(); else if (app !== lastApp || Date.now() - leftAt > 10000) go('calls');
    callApp = app; if (app) lastApp = app;
  }
  function pressCall(what) {
    if (Date.now() - cornerChanged < 1000) return note('Your call just started. Press again.');
    act({ do: 'call', what: what }, CALLFAIL);
  }
  function corner() {
    if (Date.now() - cornerChanged < 1000) return note(cornerJob === 'mic' ? 'That button is your mic now.' : 'That button is Settings now.');
    if (call()) mic(); else go('settings');
  }
  // color scheme: painted here at once, saved a moment later
  function themes() { return all('#schemes button').map(function (b) { return b.dataset.theme; }); }
  function paint(t) { document.documentElement.dataset.theme = t; themeUntil = Date.now() + 1200; setTimeout(draw, 1250); clearTimeout(themeTimer); themeTimer = setTimeout(function () { act({ do: 'setting', name: 'theme', value: t }); }, 200); draw(); }
  function slider(id, c, name) { var on = has(c); $(id).disabled = !on; if (on && dragging !== id) { $(id).min = c.min; $(id).max = c.max; $(id).value = c.value; } text(id + 'name', on ? name : name + ' is not available'); }

  // Scrolling a list by finger. The browser does the moving. This only keeps updates from pulling the list away while a finger is on it.
  var finger = false, settleAt = 0, laterTimer;
  function scrolling() { return finger || Date.now() < settleAt; }
  function later() { clearTimeout(laterTimer); laterTimer = setTimeout(draw, 350); }
  ['rows', 'choices'].forEach(function (id) {
    var box = $(id); box.addEventListener('touchstart', function () { finger = true; }, { passive: true });
    ['touchend', 'touchcancel'].forEach(function (n) { box.addEventListener(n, function () { finger = false; settleAt = Date.now() + 300; later(); }, { passive: true }); });
    box.addEventListener('scroll', function () { if (scrolling()) { settleAt = Date.now() + 300; touched = Date.now(); if (id === 'rows') sel.picked = true; later(); } }, { passive: true });
  });
  // Redraws a list where it was, and moves it only when the selection moved.
  function fill(box, items, on, follow) {
    var top = box.scrollTop; box.textContent = ''; items.forEach(function (b) { box.appendChild(b); }); box.scrollTop = top; if (follow && items[on]) items[on].scrollIntoView({ block: 'nearest' });
  }
  // The next row for a knob turn. If a finger scrolled the selection out of sight, start from what is on screen.
  function step(box, from, n) {
    var k = box.children, v = box.getBoundingClientRect(), seen = [], here = false;
    for (var i = 0; i < k.length; i++) { var r = k[i].getBoundingClientRect(), full = r.top >= v.top - 2 && r.bottom <= v.bottom + 2; if (full) seen.push(i); if (i === from && r.bottom > v.top + 10 && r.top < v.bottom - 10) here = true; }
    return here || !seen.length ? from + n : n > 0 ? seen[0] : seen[seen.length - 1];
  }

  // choosing a microphone or camera
  var KINDS = {
    mic: { list: function () { return s.devices.mics; }, title: 'Choose a microphone', none: 'No microphone found' },
    camera: { list: function () { return s.devices.cameras; }, title: 'Choose a camera', none: 'No camera found' },
    playlist: { list: function () { return s.spotify.playlists; }, title: 'Play a playlist', none: 'No playlists found', spotify: true },
    player: { list: function () { return s.spotify.devices; }, title: 'Play on', none: 'Open Spotify on a device first', spotify: true }
  };
  function choices() { return KINDS[pick.kind].list(); }
  function openPicker(kind) {
    pick = { kind: kind, at: 0, drawn: '', loading: !!KINDS[kind].spotify }; var mine = pick;
    if (pick.loading) act({ do: 'spotify', what: 'lists' }).then(function () { mine.loading = false; draw(); });
    choices().forEach(function (d, i) { if (d.current) pick.at = i; }); draw(); }
  function choose(i) {
    var d = choices()[i], kind = pick.kind; pick = null; draw(); if (!d) return;
    if (KINDS[kind].spotify) return act({ do: 'spotify', what: kind === 'player' ? 'device' : 'playlist', id: d.id });
    act({ do: 'use', kind: kind, id: d.id }, 'Could not switch to ' + d.name + '. Check the call window.');
  }
  function drawPicker() {
    var list = choices(), k = KINDS[pick.kind]; pick.at = Math.max(0, Math.min(list.length - 1, pick.at)); text('pickname', list.length ? k.title : pick.loading ? 'Loading' : k.none);
    var sig = JSON.stringify([list, pick.at]);
    if (sig !== pick.drawn && !scrolling()) {
      pick.drawn = sig; var moved = pick.shown !== pick.at; pick.shown = pick.at;
      fill($('choices'), list.map(function (d, i) {
        var b = document.createElement('button'), n = document.createElement('b'), u = document.createElement('small'); n.textContent = d.name; u.textContent = d.current ? 'In use' : '';
        b.appendChild(n); b.appendChild(u); b.className = i === pick.at ? 'on' : ''; b.onclick = function () { choose(i); }; return b;
      }), pick.at, moved);
    }
    dial(list.length ? (pick.at + 1) / list.length : null, list.length ? String(pick.at + 1) : '--', 'of ' + list.length, list.length ? 'Press to select' : '');
  }
  function deviceName(list) { var d = list.filter(function (d) { return d.current; })[0]; return d ? d.name : null; }

  // sessions: the list, and an alert on other screens when a new one needs you
  function count(st) { return s.sessions.filter(function (x) { return x.status === st; }).length; }
  function fresh(st) { return s.sessions.filter(function (x) { return x.fresh && x.status === st; }).length; }
  function openSession(id) {
    var x = s.sessions.filter(function (x) { return x.id === id; })[0]; if (!x) return;
    act({ do: 'session', id: id }, 'Could not open that session.').then(function (ok) { if (ok) note('Opened in ' + x.app + ' on your Mac.'); });
  }
  function select(at) { var l = s.sessions; sel.at = Math.max(0, Math.min(l.length - 1, at)); sel.id = l.length ? l[sel.at].id : null; }
  function drawSessions() {
    var l = s.sessions, found = -1; l.forEach(function (x, i) { if (x.id === sel.id) found = i; });
    var urgent = 0; l.some(function (x, i) { if (x.status === 'waiting') urgent = i; return x.status === 'waiting'; });
    var using = sel.picked && Date.now() - touched < 15000; select(using ? (found >= 0 ? found : sel.at) : urgent); // follow your pick while you use it, else sit on whatever needs you, so a press opens it
    $('clear').style.display = l.length ? 'none' : 'block'; $('rows').style.display = $('sorts').style.display = l.length ? '' : 'none';
    var sig = JSON.stringify([l, sel.at]); if (sig === rowsDrawn || scrolling()) return; rowsDrawn = sig;
    var moved = !using || sel.shown !== sel.id; sel.shown = sel.id;
    fill($('rows'), l.map(function (x, i) {
      var b = document.createElement('button'), t = document.createElement('b'), w = document.createElement('small'), a = document.createElement('i');
      t.textContent = x.title; w.textContent = x.reason + ', ' + x.ago + (x.earlier ? ', and ' + x.earlier + ' earlier' : ''); a.textContent = x.app; a.className = 'app ' + x.app.toLowerCase();
      b.appendChild(t); b.appendChild(w); b.appendChild(a); b.className = x.status + (i === sel.at ? ' on' : ''); b.onclick = function () { openSession(x.id); }; return b;
    }), sel.at, moved);
  }
  function hideAlert() { alertId = null; clearTimeout(alertTimer); cls('alert', ''); }
  function watchSessions() {
    var now = {}, news = null; s.sessions.forEach(function (x) { if (x.status !== 'waiting' || !x.fresh) return; now[x.id] = true; if (known && !known[x.id] && !news) news = x; }); // only urgent ones interrupt
    known = now; if (alertId && !now[alertId]) hideAlert();
    if (!news || at === 'sessions') return;
    alertId = news.id; text('alerttitle', news.title); text('alertwhy', news.reason + '. Tap to open.'); text('alertapp', news.app); cls('alertapp', 'app ' + news.app.toLowerCase()); cls('alert', 'on');
    clearTimeout(alertTimer); alertTimer = setTimeout(hideAlert, 12000);
  }

  function draw() {
    if (!s) return;
    if (Date.now() > themeUntil && document.documentElement.dataset.theme !== s.theme) document.documentElement.dataset.theme = s.theme;
    all('[data-mode]').forEach(function (b) { b.className = b.dataset.mode === s.settings.mode ? 'on' : ''; });
    SCREENS.concat('picker').forEach(function (n) { cls(n, n === (pick ? 'picker' : at) ? 'on' : ''); });
    all('[data-tab]').forEach(function (b) { b.className = b.dataset.tab === (at === 'light' || at === 'camera' ? 'desk' : at) ? 'on' : ''; });
    all('[data-sort]').forEach(function (b) { b.className = b.dataset.sort === s.settings.sort ? 'on' : ''; }); all('#schemes button').forEach(function (b) { b.className = b.dataset.theme === document.documentElement.dataset.theme ? 'on' : ''; });
    cls('back', pick || trail.length || at !== 'sessions' ? 'on' : '');
    var need = count('waiting'); var urgentNew = fresh('waiting'), doneNew = fresh('finished'); text('dot', urgentNew || doneNew ? String(urgentNew || doneNew) : ''); cls('dot', urgentNew ? 'urgent' : doneNew ? 'done' : ''); drawSessions();
    var c = call(), wait = s.pending || {}, micwait = c && wait.mic ? (c.muted ? 'Unmuting' : 'Muting') : '', o = s.output, l = s.litra, m = s.media, cam = s.camera;
    text('corner', c ? micwait || (c.muted ? 'Mic muted' : 'Mic live') : 'Settings'); cls('corner', c ? (micwait ? '' : c.muted ? 'muted' : 'live') : at === 'settings' ? 'on' : '');
    // calls
    text('callname', c ? (c === s.zoom ? 'Zoom call' : 'Teams call') : 'No call right now');
    $('incall').style.display = c ? '' : 'none'; $('nocall').style.display = c ? 'none' : '';
    text('callhelp', s.trusted ? 'Join a Zoom or Teams call on the Mac and its controls appear here.' : 'Turn on Accessibility for this controller in System Settings, Privacy & Security, so it can press the call buttons.');
    if (c) {
      text('mic', micwait || (c.muted ? 'Muted' : 'Mic is live')); cls('mic', micwait ? 'wait' : c.muted ? 'muted' : '');
      text('cam', c.camera === undefined ? 'Camera' : wait.cam ? (c.camera ? 'Stopping' : 'Starting') : c.camera ? 'Stop camera' : 'Start camera'); cls('cam', c.camera === false ? 'off' : '');
      text('hand', c.hand ? 'Lower hand' : 'Raise hand'); cls('hand', c.hand ? 'up' : '');
    }
    text('micname', wait.usemic ? 'Switching' : deviceName(s.devices.mics) || 'None');
    var zoomed = s.zoom.inCall; $('devices').children[1].disabled = !zoomed; text('cameraname', wait.usecamera ? 'Switching' : zoomed ? deviceName(s.devices.cameras) || 'Off' : 'In Zoom calls only');
    // music: Spotify when it is playing something, otherwise whatever macOS reports
    var sp = s.spotify, t = sp.connected && sp.track, playing = t ? sp.playing : m.playing, k = '&k=' + encodeURIComponent(key);
    text('title', t ? t.title : m.title || 'Nothing playing'); text('artist', t ? t.artist : m.title ? m.artist || '' : sp.connected ? 'Pick a playlist to start.' : 'Start music on the Mac.');
    text('source', sp.problem || (t ? 'Spotify' + (sp.device ? ' on ' + sp.device.name : '') : m.title ? m.app || '' : ''));
    text('play', playing ? 'Pause' : 'Play'); $('art').style.backgroundImage = t ? (t.art ? 'url("/cover?v=' + encodeURIComponent(t.uri) + k + '")' : '') : m.art ? 'url("/art?v=' + m.art + k + '")' : '';
    $('like').style.display = t ? '' : 'none'; text('like', t && t.liked ? 'Liked' : 'Like'); cls('like', t && t.liked ? 'set' : '');
    all('[data-pick=playlist], [data-pick=player]').forEach(function (b) { b.style.display = sp.connected ? '' : 'none'; }); $('connect').style.display = sp.connected ? 'none' : ''; text('connect', 'Connect Spotify');
    text('speaker', o.muted ? 'Muted' : 'Mute'); cls('speaker', o.muted ? 'muted' : '');
    // light
    $('lamp').disabled = $('warmth').disabled = !l.connected;
    text('lamp', !l.connected ? 'Light not plugged in' : l.on ? 'Light is on' : 'Turn light on'); cls('lamp', l.on ? 'lit' : '');
    var w = (l.temperature - 2700) / 3800; $('lamp').style.background = l.on ? (w < .35 ? '#ffc885' : w < .75 ? '#fff0d8' : '#dbe8ff') : '';
    if (l.connected && dragging !== 'warmth') $('warmth').value = l.temperature; text('warmthname', l.connected ? 'Warmth, ' + l.temperature + ' K' : 'Warmth');
    // camera
    [['autofocus', 'Autofocus'], ['autowhite', 'Auto color']].forEach(function (p) { var v = cam[p[0]]; $(p[0]).disabled = !has(v); text(p[0], p[1] + (has(v) ? (v.value ? ' is on' : ' is off') : '')); cls(p[0], has(v) && v.value ? 'set' : ''); });
    slider('cambright', cam.brightness, 'Picture brightness'); slider('camcontrast', cam.contrast, 'Contrast');
    if (pick) return drawPicker();
    // dial follows the open screen
    if (at === 'settings') { var all4 = themes(), n4 = all4.indexOf(document.documentElement.dataset.theme) + 1; return dial(n4 / all4.length, String(n4), 'of ' + all4.length, 'Press when done'); }
    if (at === 'sessions') { var done = count('finished'); return dial(need || done ? 1 : 0, String(need || done), need ? (need === 1 ? 'needs you' : 'need you') : done ? 'finished' : 'All clear', s.sessions.length ? 'Press to open' : '', need ? 'alert' : 'idle'); }
    if (at === 'light') { var b = l.connected ? (l.brightness - 20) / 230 : null; return dial(b, b === null ? '--' : String(Math.round(b * 100)), 'Brightness', l.on ? 'Press for off' : 'Press for on', l.on ? '' : 'idle'); }
    if (at === 'camera') { var z = has(cam.zoom) ? cam.zoom : null; return dial(z ? (z.value - z.min) / (z.max - z.min) : null, z ? (z.value / 100).toFixed(1) + 'x' : '--', 'Zoom', 'Press for 1.0x'); }
    var away = at === 'music' && t && playing && sp.device && !sp.device.computer, v = away ? sp.device.volume : o.volume, hush = !away && o.muted; // music on another speaker: the knob controls that speaker
    dial(v === undefined || v === null ? null : v / 100, v === undefined || v === null ? '--' : String(v), hush ? 'Speakers muted' : away ? 'Spotify volume' : 'Volume', at === 'calls' ? (c ? (c.muted ? 'Press to unmute' : 'Press to mute mic') : '') : playing ? 'Press to pause' : 'Press to play', hush ? 'idle' : '');
  }

  var CALLFAIL = 'The call app did not confirm that. Check the call window.';
  function mic() { if (call()) pressCall('mic'); else note('You are not in a call.'); }
  function press() {
    if (!s) return;
    if (pick) return choose(pick.at);
    if (at === 'settings') back(); else if (at === 'sessions') { if (sel.id) openSession(sel.id); } else if (at === 'calls') mic(); else if (at === 'music') act({ do: 'media', key: 'play' });
    else if (at === 'light') act({ do: 'light', on: !s.litra.on }, 'The light did not respond.'); else act({ do: 'camera', name: 'zoom', value: 100 }, 'The webcam did not respond.');
  }
  // knob turns arrive in bursts, so add them up and send at most one change every 60 ms
  var turned = 0, turnTimer = null;
  function turn(n) {
    finger = false; settleAt = 0; // the knob takes over from a finger at once
    if (pick) { pick.at = step($('choices'), pick.at, n); return drawPicker(); }
    if (at === 'sessions') { if (s) { select(step($('rows'), sel.at, n)); sel.picked = true; drawSessions(); } return; }
    if (at === 'settings') { var t4 = themes(), i4 = t4.indexOf(document.documentElement.dataset.theme) + n; if (t4[i4]) paint(t4[i4]); return; }
    turned += n; if (turnTimer) return;
    turnTimer = setTimeout(function () { var t = turned; turned = 0; turnTimer = null; if (!t) return;
      if (at === 'light') act({ do: 'light', step: t * 8 }, 'The light did not respond.'); else if (at === 'camera') act({ do: 'camera', name: 'zoom', step: t * 10 }, 'The webcam did not respond.');
      else act({ do: 'volume', step: t * 2 }, 'This speaker has no volume control.'); }, 60);
  }
  addEventListener('wheel', function (e) { e.preventDefault(); var d = e.deltaX || e.deltaY; if (d) turn(d > 0 ? 1 : -1); }, { passive: false });
  addEventListener('keydown', function (e) {
    if (e.repeat) return; var n = '1234'.indexOf(e.key);
    if (e.key && n >= 0) button(n); else if (e.key === 'm' || e.key === 'M') { if (s) corner(); } else if (e.key === 'Enter') press(); else if (e.key === 'Escape') back(); else return;
    e.preventDefault();
  });
  // any use counts as activity; after two quiet minutes outside a call, go back to sessions
  ['keydown', 'wheel', 'mousedown', 'touchstart'].forEach(function (n) { addEventListener(n, function () { touched = Date.now(); }, { capture: true, passive: true }); });
  setInterval(function () { if (s && at !== 'sessions' && !call() && Date.now() - touched > 120000) { trail = []; open('sessions'); } }, 5000);
  addEventListener('contextmenu', function (e) { e.preventDefault(); });
  all('[data-tab]').forEach(function (b) { b.onclick = function () { button(['sessions', 'calls', 'music', 'desk'].indexOf(b.dataset.tab)); }; });
  $('corner').onclick = function () { if (s) corner(); }; $('back').onclick = back;
  all('[data-mode]').forEach(function (b) { b.onclick = function () { themeUntil = 0; clearTimeout(themeTimer); act({ do: 'setting', name: 'mode', value: b.dataset.mode }); }; });
  all('[data-sort]').forEach(function (b) { b.onclick = function () { sel = { id: null, at: 0 }; touched = 0; act({ do: 'setting', name: 'sort', value: b.dataset.sort }); }; });
  all('#schemes button').forEach(function (b) { b.onclick = function () { paint(b.dataset.theme); }; });
  all('[data-desk]').forEach(function (b) { b.onclick = function () { go(b.dataset.desk); }; });
  $('alert').onclick = function () { var id = alertId; hideAlert(); if (id) openSession(id); };
  $('like').onclick = function () { act({ do: 'spotify', what: 'like' }); };
  $('connect').onclick = function () { act({ do: 'spotify', what: 'connect' }).then(function (ok) { if (ok) note('Finish connecting Spotify on your Mac.'); }); };
  all('[data-call]').forEach(function (b) { b.onclick = function () { pressCall(b.dataset.call); }; });
  all('[data-pick]').forEach(function (b) { b.onclick = function () { openPicker(b.dataset.pick); }; });
  all('[data-open]').forEach(function (b) { b.onclick = function () { act({ do: 'open', app: b.dataset.open }); }; });
  all('[data-media]').forEach(function (b) { b.onclick = function () { act({ do: 'media', key: b.dataset.media }); }; });
  $('leave').onclick = function () { // two taps, so a brush of the screen never drops a call
    clearTimeout(leaveTimer); var reset = function () { cls('leave', ''); text('leave', 'Leave'); };
    if ($('leave').className === 'sure') { reset(); pressCall('leave'); } else { cls('leave', 'sure'); text('leave', 'Tap again to leave'); leaveTimer = setTimeout(reset, 3000); }
  };
  $('speaker').onclick = function () { act({ do: 'mute' }, 'This speaker cannot be muted.'); };
  $('lamp').onclick = function () { act({ do: 'light', on: !s.litra.on }, 'The light did not respond.'); };
  ['autofocus', 'autowhite'].forEach(function (n) { $(n).onclick = function () { act({ do: 'camera', name: n, value: s.camera[n].value ? 0 : 1 }, 'The webcam did not respond.'); }; });
  [['warmth', function (v) { return { do: 'light', temperature: v }; }], ['cambright', function (v) { return { do: 'camera', name: 'brightness', value: v }; }], ['camcontrast', function (v) { return { do: 'camera', name: 'contrast', value: v }; }]].forEach(function (p) {
    var el = $(p[0]), t = null; el.oninput = function () { dragging = p[0]; if (!t) t = setTimeout(function () { t = null; act(p[1](Number(el.value)), 'That did not respond.'); }, 80); };
    el.onchange = function () { setTimeout(function () { dragging = null; }, 600); };
  });
  var es = new EventSource('/events?k=' + encodeURIComponent(key));
  es.onmessage = function (e) { s = JSON.parse(e.data); watchSessions(); watchCall(); draw(); };
  es.onerror = function () { note('Waiting for the Mac.'); };
  open('sessions');
})();
