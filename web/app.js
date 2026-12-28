// Written for the Car Thing's Chromium 69: no optional chaining or nullish operators here.
(function () {
  var key = location.hash.slice(1), $ = function (id) { return document.getElementById(id); }, all = function (q) { return [].slice.call(document.querySelectorAll(q)); };
  var tabs = ['sessions', 'calls', 'music', 'desk'], tab = 'sessions', desk = 'light', pick = null, sel = { id: null, at: 0 }, known = null, alertId = null, alertTimer, touched = 0, rowsDrawn = '', s = null, noteTimer, leaveTimer, dragging = null;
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
  function screen() { return tab === 'desk' ? desk : tab; }
  function show(t) {
    if (t === 'desk' && tab === 'desk' && !pick) desk = desk === 'light' ? 'camera' : 'light'; // the same button again switches between the two
    tab = t; pick = null; if (t === 'sessions') { sel = { id: null, at: 0 }; hideAlert(); }
    all('[data-tab]').forEach(function (b) { b.className = b.dataset.tab === t ? 'on' : ''; }); act({ do: 'screen', name: screen() }); draw();
  }
  function slider(id, c, name) { var on = has(c); $(id).disabled = !on; if (on && dragging !== id) { $(id).min = c.min; $(id).max = c.max; $(id).value = c.value; } text(id + 'name', on ? name : name + ' is not available'); }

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
    if (sig !== pick.drawn) {
      pick.drawn = sig; $('choices').textContent = '';
      list.forEach(function (d, i) {
        var b = document.createElement('button'), n = document.createElement('b'), u = document.createElement('small'); n.textContent = d.name; u.textContent = d.current ? 'In use' : '';
        b.appendChild(n); b.appendChild(u); b.className = i === pick.at ? 'on' : ''; b.onclick = function () { choose(i); }; $('choices').appendChild(b); if (i === pick.at) b.scrollIntoView({ block: 'nearest' });
      });
    }
    dial(list.length ? (pick.at + 1) / list.length : null, list.length ? String(pick.at + 1) : '--', 'of ' + list.length, list.length ? 'Press to select' : '');
  }
  function deviceName(list) { var d = list.filter(function (d) { return d.current; })[0]; return d ? d.name : null; }

  // sessions: the list, and an alert on other screens when a new one needs you
  function count(st) { return s.sessions.filter(function (x) { return x.status === st; }).length; }
  function openSession(id) {
    var x = s.sessions.filter(function (x) { return x.id === id; })[0]; if (!x) return;
    act({ do: 'session', id: id }, 'Could not open that session.').then(function (ok) { if (ok) note('Opened in ' + x.app + ' on your Mac.'); });
  }
  function select(at) { var l = s.sessions; sel.at = Math.max(0, Math.min(l.length - 1, at)); sel.id = l.length ? l[sel.at].id : null; }
  function drawSessions() {
    var l = s.sessions, found = -1; l.forEach(function (x, i) { if (x.id === sel.id) found = i; });
    select(found >= 0 && Date.now() - touched < 15000 ? found : sel.id && Date.now() - touched < 15000 ? sel.at : 0); // follow your pick while you use it, else stay on the most urgent
    $('clear').style.display = l.length ? 'none' : 'block'; $('rows').style.display = l.length ? '' : 'none';
    var sig = JSON.stringify([l, sel.at]); if (sig === rowsDrawn) return; rowsDrawn = sig; $('rows').textContent = '';
    l.forEach(function (x, i) {
      var b = document.createElement('button'), t = document.createElement('b'), w = document.createElement('small'), a = document.createElement('i');
      t.textContent = x.title; w.textContent = x.reason + ', ' + x.ago + (x.earlier ? ', and ' + x.earlier + ' earlier' : ''); a.textContent = x.app;
      b.appendChild(t); b.appendChild(w); b.appendChild(a); b.className = x.status + (i === sel.at ? ' on' : ''); b.onclick = function () { openSession(x.id); }; $('rows').appendChild(b);
      if (i === sel.at) b.scrollIntoView({ block: 'nearest' });
    });
  }
  function hideAlert() { alertId = null; clearTimeout(alertTimer); cls('alert', ''); }
  function watchSessions() {
    var now = {}, fresh = null; s.sessions.forEach(function (x) { if (x.status === 'working') return; now[x.id] = x.status; if (known && known[x.id] !== x.status && !fresh) fresh = x; });
    known = now; if (alertId && !now[alertId]) hideAlert();
    if (!fresh || tab === 'sessions') return;
    alertId = fresh.id; text('alerttitle', fresh.title); text('alertwhy', fresh.app + ': ' + fresh.reason.toLowerCase() + '. Tap to open.'); cls('alert', 'on');
    clearTimeout(alertTimer); alertTimer = setTimeout(hideAlert, 12000);
  }

  function draw() {
    if (!s) return;
    ['sessions', 'calls', 'music', 'light', 'camera', 'picker'].forEach(function (n) { cls(n, n === (pick ? 'picker' : screen()) ? 'on' : ''); });
    var need = count('waiting'); text('badge', need ? String(need) : ''); cls('badge', need ? 'on' : ''); drawSessions();
    var c = call(), wait = s.pending || {}, micwait = c && wait.mic ? (c.muted ? 'Unmuting' : 'Muting') : '', o = s.output, l = s.litra, m = s.media, cam = s.camera;
    text('micflag', c ? micwait || (c.muted ? 'Mic muted' : 'Mic live') : ''); cls('micflag', c && !micwait ? (c.muted ? 'muted' : 'live') : '');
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
    if (tab === 'sessions') { var done = count('finished'); return dial(need || done ? 1 : 0, String(need || done), need ? (need === 1 ? 'needs you' : 'need you') : done ? 'finished' : 'All clear', s.sessions.length ? 'Press to open' : '', need ? 'alert' : 'idle'); }
    if (screen() === 'light') { var b = l.connected ? (l.brightness - 20) / 230 : null; return dial(b, b === null ? '--' : String(Math.round(b * 100)), 'Brightness', l.on ? 'Press for off' : 'Press for on', l.on ? '' : 'idle'); }
    if (screen() === 'camera') { var z = has(cam.zoom) ? cam.zoom : null; return dial(z ? (z.value - z.min) / (z.max - z.min) : null, z ? (z.value / 100).toFixed(1) + 'x' : '--', 'Zoom', 'Press for 1.0x'); }
    var away = tab === 'music' && t && playing && sp.device && !sp.device.computer, v = away ? sp.device.volume : o.volume, hush = !away && o.muted; // music on another speaker: the knob controls that speaker
    dial(v === undefined || v === null ? null : v / 100, v === undefined || v === null ? '--' : String(v), hush ? 'Speakers muted' : away ? 'Spotify volume' : 'Volume', tab === 'calls' ? (c ? (c.muted ? 'Press to unmute' : 'Press to mute mic') : '') : playing ? 'Press to pause' : 'Press to play', hush ? 'idle' : '');
  }

  var CALLFAIL = 'The call app did not confirm that. Check the call window.';
  function mic() { if (call()) act({ do: 'call', what: 'mic' }, CALLFAIL); else note('You are not in a call.'); }
  function press() {
    if (!s) return;
    if (pick) return choose(pick.at);
    if (tab === 'sessions') { if (sel.id) openSession(sel.id); } else if (tab === 'calls') mic(); else if (tab === 'music') act({ do: 'media', key: 'play' });
    else if (screen() === 'light') act({ do: 'light', on: !s.litra.on }, 'The light did not respond.'); else act({ do: 'camera', name: 'zoom', value: 100 }, 'The webcam did not respond.');
  }
  // knob turns arrive in bursts, so add them up and send at most one change every 60 ms
  var turned = 0, turnTimer = null;
  function turn(n) {
    if (pick) { pick.at += n; return drawPicker(); }
    if (tab === 'sessions') { if (s) { select(sel.at + n); drawSessions(); } return; }
    turned += n; if (turnTimer) return;
    turnTimer = setTimeout(function () { var t = turned; turned = 0; turnTimer = null; if (!t) return;
      if (screen() === 'light') act({ do: 'light', step: t * 8 }, 'The light did not respond.'); else if (screen() === 'camera') act({ do: 'camera', name: 'zoom', step: t * 10 }, 'The webcam did not respond.');
      else act({ do: 'volume', step: t * 2 }, 'This speaker has no volume control.'); }, 60);
  }
  addEventListener('wheel', function (e) { e.preventDefault(); var d = e.deltaX || e.deltaY; if (d) turn(d > 0 ? 1 : -1); }, { passive: false });
  addEventListener('keydown', function (e) {
    if (e.repeat) return; var n = '1234'.indexOf(e.key);
    if (e.key && n >= 0) show(tabs[n]); else if (e.key === 'm' || e.key === 'M') mic(); else if (e.key === 'Enter') press(); else if (e.key === 'Escape') { if (pick) { pick = null; draw(); } else show('sessions'); } else return;
    e.preventDefault();
  });
  // any use counts as activity; after two quiet minutes outside a call, go back to sessions
  ['keydown', 'wheel', 'mousedown', 'touchstart'].forEach(function (n) { addEventListener(n, function () { touched = Date.now(); }, { capture: true, passive: true }); });
  setInterval(function () { if (s && tab !== 'sessions' && !call() && Date.now() - touched > 120000) show('sessions'); }, 5000);
  addEventListener('contextmenu', function (e) { e.preventDefault(); });
  all('[data-tab]').forEach(function (b) { b.onclick = function () { show(b.dataset.tab); }; });
  all('[data-desk]').forEach(function (b) { b.onclick = function () { desk = b.dataset.desk; act({ do: 'screen', name: desk }); draw(); }; });
  $('alert').onclick = function () { var id = alertId; hideAlert(); if (id) openSession(id); };
  $('like').onclick = function () { act({ do: 'spotify', what: 'like' }); };
  $('connect').onclick = function () { act({ do: 'spotify', what: 'connect' }).then(function (ok) { if (ok) note('Finish connecting Spotify on your Mac.'); }); };
  all('[data-call]').forEach(function (b) { b.onclick = function () { act({ do: 'call', what: b.dataset.call }, CALLFAIL); }; });
  all('[data-pick]').forEach(function (b) { b.onclick = function () { openPicker(b.dataset.pick); }; });
  all('[data-open]').forEach(function (b) { b.onclick = function () { act({ do: 'open', app: b.dataset.open }); }; });
  all('[data-media]').forEach(function (b) { b.onclick = function () { act({ do: 'media', key: b.dataset.media }); }; });
  $('leave').onclick = function () { // two taps, so a brush of the screen never drops a call
    clearTimeout(leaveTimer); var reset = function () { cls('leave', ''); text('leave', 'Leave'); };
    if ($('leave').className === 'sure') { reset(); act({ do: 'call', what: 'leave' }, CALLFAIL); } else { cls('leave', 'sure'); text('leave', 'Tap again to leave'); leaveTimer = setTimeout(reset, 3000); }
  };
  $('speaker').onclick = function () { act({ do: 'mute' }, 'This speaker cannot be muted.'); };
  $('lamp').onclick = function () { act({ do: 'light', on: !s.litra.on }, 'The light did not respond.'); };
  ['autofocus', 'autowhite'].forEach(function (n) { $(n).onclick = function () { act({ do: 'camera', name: n, value: s.camera[n].value ? 0 : 1 }, 'The webcam did not respond.'); }; });
  [['warmth', function (v) { return { do: 'light', temperature: v }; }], ['cambright', function (v) { return { do: 'camera', name: 'brightness', value: v }; }], ['camcontrast', function (v) { return { do: 'camera', name: 'contrast', value: v }; }]].forEach(function (p) {
    var el = $(p[0]), t = null; el.oninput = function () { dragging = p[0]; if (!t) t = setTimeout(function () { t = null; act(p[1](Number(el.value)), 'That did not respond.'); }, 80); };
    el.onchange = function () { setTimeout(function () { dragging = null; }, 600); };
  });
  var es = new EventSource('/events?k=' + encodeURIComponent(key));
  es.onmessage = function (e) { s = JSON.parse(e.data); watchSessions(); draw(); };
  es.onerror = function () { note('Waiting for the Mac.'); };
  show('sessions');
})();
