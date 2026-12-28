// Written for the Car Thing's Chromium 69: no optional chaining or nullish operators here.
(function () {
  var key = location.hash.slice(1), $ = function (id) { return document.getElementById(id); }, all = function (q) { return [].slice.call(document.querySelectorAll(q)); };
  var tabs = ['calls', 'music', 'light', 'camera'], tab = 'calls', pick = null, s = null, noteTimer, leaveTimer, dragging = null;
  var TICKS = 33, lines = [];
  for (var i = 0; i < TICKS; i++) { // filled from the bottom up, the way the knob's left edge travels when turned clockwise
    var a = (Math.PI / 180) * (180 - 62 + (124 * i) / (TICKS - 1)), l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', 300 + 196 * Math.cos(a)); l.setAttribute('y1', 212 + 196 * Math.sin(a)); l.setAttribute('x2', 300 + 222 * Math.cos(a)); l.setAttribute('y2', 212 + 222 * Math.sin(a));
    $('ticks').appendChild(l); lines.push(l);
  }
  function note(t) { $('note').textContent = t; $('note').className = 'on'; clearTimeout(noteTimer); noteTimer = setTimeout(function () { $('note').className = ''; }, 3500); }
  function act(o, fail) {
    return fetch('/do', { method: 'POST', headers: { 'x-key': key }, body: JSON.stringify(o) }).then(function (r) { return r.json(); })
      .then(function (r) { if (!r.ok) note(fail || 'That did not work.'); return r.ok; }).catch(function () { note('The Mac is not responding.'); });
  }
  function text(id, t) { if ($(id).textContent !== t) $(id).textContent = t; }
  function cls(id, c) { if ($(id).className !== c) $(id).className = c; }
  function has(c) { return c && !c.error && c.value !== undefined; }
  function call() { return s.zoom.inCall ? s.zoom : s.teams.inCall ? s.teams : null; }
  function dial(frac, value, what, press, idle) {
    var lit = frac === null ? 0 : Math.max(frac > 0 ? 1 : 0, Math.round(frac * TICKS));
    for (var i = 0; i < TICKS; i++) lines[i].setAttribute('class', i < lit ? 'lit' : '');
    text('value', value); text('what', what); text('press', press); cls('dial', idle ? 'idle' : '');
  }
  function show(t) { tab = t; pick = null; all('[data-tab]').forEach(function (b) { b.className = b.dataset.tab === t ? 'on' : ''; }); act({ do: 'screen', name: t }); draw(); }
  function slider(id, c, name) { var on = has(c); $(id).disabled = !on; if (on && dragging !== id) { $(id).min = c.min; $(id).max = c.max; $(id).value = c.value; } text(id + 'name', on ? name : name + ' is not available'); }

  // choosing a microphone or camera
  var KINDS = { mic: { list: 'mics', title: 'Choose a microphone', none: 'No microphone found' }, camera: { list: 'cameras', title: 'Choose a camera', none: 'No camera found' } };
  function choices() { return s.devices[KINDS[pick.kind].list]; }
  function openPicker(kind) { pick = { kind: kind, at: 0, drawn: '' }; choices().forEach(function (d, i) { if (d.current) pick.at = i; }); draw(); }
  function choose(i) {
    var d = choices()[i], kind = pick.kind; pick = null; draw(); if (!d) return;
    act({ do: 'use', kind: kind, id: d.id }, 'Could not switch to ' + d.name + '. Check the call window.');
  }
  function drawPicker() {
    var list = choices(), k = KINDS[pick.kind]; pick.at = Math.max(0, Math.min(list.length - 1, pick.at)); text('pickname', list.length ? k.title : k.none);
    var sig = JSON.stringify([list, pick.at]);
    if (sig !== pick.drawn) {
      pick.drawn = sig; $('choices').textContent = '';
      list.forEach(function (d, i) {
        var b = document.createElement('button'), n = document.createElement('b'), u = document.createElement('small'); n.textContent = d.name; u.textContent = d.current ? 'In use' : '';
        b.appendChild(n); b.appendChild(u); b.className = i === pick.at ? 'on' : ''; b.onclick = function () { choose(i); }; $('choices').appendChild(b); if (i === pick.at) b.scrollIntoView({ block: 'nearest' });
      });
    }
    dial(list.length ? (pick.at + 1) / list.length : null, list.length ? String(pick.at + 1) : '--', 'of ' + list.length, 'Press to select', false);
  }
  function deviceName(list) { var d = list.filter(function (d) { return d.current; })[0]; return d ? d.name : null; }

  function draw() {
    if (!s) return;
    tabs.concat('picker').forEach(function (n) { cls(n, n === (pick ? 'picker' : tab) ? 'on' : ''); });
    var c = call(), wait = s.pending || {}, micwait = c && wait.mic ? (c.muted ? 'Unmuting' : 'Muting') : '', o = s.output, l = s.litra, m = s.media, cam = s.camera;
    text('micflag', c ? micwait || (c.muted ? 'Mic muted' : 'Mic live') : 'No call'); cls('micflag', c && !micwait ? (c.muted ? 'muted' : 'live') : '');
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
    // music
    text('title', m.title || 'Nothing playing'); text('artist', m.title ? [m.artist, m.app].filter(Boolean).join(', on ') : 'Start music on the Mac and it shows up here.');
    text('play', m.playing ? 'Pause' : 'Play'); $('art').style.backgroundImage = m.art ? 'url(/art?v=' + m.art + '&k=' + encodeURIComponent(key) + ')' : '';
    text('speaker', o.muted ? 'Speakers muted' : 'Mute speakers'); cls('speaker', o.muted ? 'muted' : '');
    // light
    text('lightname', l.connected ? 'Litra Glow' : 'Litra Glow is not plugged in'); $('lamp').disabled = $('warmth').disabled = !l.connected;
    text('lamp', l.on ? 'Light is on' : 'Turn light on'); cls('lamp', l.on ? 'lit' : '');
    var w = (l.temperature - 2700) / 3800; $('lamp').style.background = l.on ? (w < .35 ? '#ffc885' : w < .75 ? '#fff0d8' : '#dbe8ff') : '';
    if (l.connected && dragging !== 'warmth') $('warmth').value = l.temperature; text('warmthname', l.connected ? 'Warmth, ' + l.temperature + ' K' : 'Warmth');
    // camera
    text('camname', cam.connected ? 'C920 webcam' : cam.connected === false ? 'Webcam is not plugged in' : 'Reading the webcam');
    [['autofocus', 'Autofocus'], ['autowhite', 'Auto color']].forEach(function (p) { var v = cam[p[0]]; $(p[0]).disabled = !has(v); text(p[0], p[1] + (has(v) ? (v.value ? ' is on' : ' is off') : '')); cls(p[0], has(v) && v.value ? 'set' : ''); });
    slider('cambright', cam.brightness, 'Picture brightness'); slider('camcontrast', cam.contrast, 'Contrast');
    if (pick) return drawPicker();
    // dial follows the open screen
    if (tab === 'light') { var b = l.connected ? (l.brightness - 20) / 230 : null; dial(b, b === null ? '--' : String(Math.round(b * 100)), 'Brightness', l.on ? 'Press for off' : 'Press for on', !l.on); }
    else if (tab === 'camera') { var z = has(cam.zoom) ? cam.zoom : null; dial(z ? (z.value - z.min) / (z.max - z.min) : null, z ? (z.value / 100).toFixed(1) + 'x' : '--', 'Zoom', 'Press for 1.0x', false); }
    else { var v = o.volume; dial(v === undefined ? null : v / 100, v === undefined ? '--' : String(v), o.muted ? 'Speakers muted' : 'Volume', tab === 'calls' ? (c ? (c.muted ? 'Press to unmute' : 'Press to mute mic') : '') : (m.playing ? 'Press to pause' : 'Press to play'), o.muted); }
  }

  var CALLFAIL = 'The call app did not confirm that. Check the call window.';
  function mic() { if (call()) act({ do: 'call', what: 'mic' }, CALLFAIL); else note('You are not in a call.'); }
  function press() {
    if (!s) return;
    if (pick) return choose(pick.at);
    if (tab === 'calls') mic(); else if (tab === 'music') act({ do: 'media', key: 'play' });
    else if (tab === 'light') act({ do: 'light', on: !s.litra.on }, 'The light did not respond.'); else act({ do: 'camera', name: 'zoom', value: 100 }, 'The webcam did not respond.');
  }
  // knob turns arrive in bursts, so add them up and send at most one change every 60 ms
  var turned = 0, turnTimer = null;
  function turn(n) {
    if (pick) { pick.at += n; return drawPicker(); }
    turned += n; if (turnTimer) return;
    turnTimer = setTimeout(function () { var t = turned; turned = 0; turnTimer = null; if (!t) return;
      if (tab === 'light') act({ do: 'light', step: t * 8 }, 'The light did not respond.'); else if (tab === 'camera') act({ do: 'camera', name: 'zoom', step: t * 10 }, 'The webcam did not respond.');
      else act({ do: 'volume', step: t * 2 }, 'This speaker has no volume control.'); }, 60);
  }
  addEventListener('wheel', function (e) { e.preventDefault(); var d = e.deltaX || e.deltaY; if (d) turn(d > 0 ? 1 : -1); }, { passive: false });
  addEventListener('keydown', function (e) {
    if (e.repeat) return; var n = '1234'.indexOf(e.key);
    if (e.key && n >= 0) show(tabs[n]); else if (e.key === 'm' || e.key === 'M') mic(); else if (e.key === 'Enter') press(); else if (e.key === 'Escape') show('calls'); else return;
    e.preventDefault();
  });
  addEventListener('contextmenu', function (e) { e.preventDefault(); });
  all('[data-tab]').forEach(function (b) { b.onclick = function () { show(b.dataset.tab); }; });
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
  es.onmessage = function (e) { s = JSON.parse(e.data); draw(); };
  es.onerror = function () { note('Waiting for the Mac.'); };
  show('calls');
})();
