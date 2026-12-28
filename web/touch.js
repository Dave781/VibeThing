// Finger taps. The browser drops a tap when the finger rests, rolls, or lands a little off, so this presses the button itself.
// It knows nothing else about the page. Written for the Car Thing's Chromium 69: no optional chaining or nullish operators here.
(() => {
  const NEAR = 16, FAR = 24, REST = 2000; // in px: how far off a button a finger may land, and how far off it may move before it lifts. In ms: longer than this is a hand resting, not a press
  const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]]; // where to look for a button the finger just missed
  let press = null, liftedAt = -REST, list, movedAt = 0; // press: the button under the finger, as it was when the finger landed. list: the last one that scrolled

  document.documentElement.style.touchAction = 'none'; // or a finger that rolls on a button counts as a scroll. Lists still scroll, because they allow it themselves.

  const control = (x, y) => { const e = document.elementFromPoint(x, y); return e && e.closest('button, input, a'); };
  // The button at a point, or else the nearest enabled one within reach. It goes by what is on screen, so it never finds one under a card or scrolled out of its list.
  function find(x, y) {
    let c = control(x, y); for (let d = 2; !c && d <= NEAR; d += 2) c = AROUND.map(([h, v]) => control(x + h * d, y + v * d)).find(k => k && !k.disabled);
    return c && c.matches('button:enabled') ? c : null;
  }
  const theirs = e => e.target.closest('input:enabled, a'); // sliders and links stay with the browser
  function drop() { if (press) delete press.button.dataset.down; press = null; }

  function land(e) {
    drop(); if (theirs(e)) return;
    e.target.addEventListener('touchend', lift); // on the very thing the finger landed on, because that is where the lift goes, even after a redraw took it off the page
    const { clientX: x, clientY: y } = e.touches[0], button = e.touches.length === 1 && find(x, y);
    if (!button || (Date.now() - movedAt < 100 && list.contains(button))) return; // a finger on a list that is still gliding is there to stop it
    press = { button, x, y, at: Date.now(), box: button.getBoundingClientRect(), says: button.textContent }; button.dataset.down = '';
  }
  function move(e) {
    if (!press) return; const { clientX: x, clientY: y } = e.changedTouches[0], b = press.box;
    if (Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)) > FAR) drop();
  }
  function lift(e) {
    if (theirs(e)) return; move(e); const p = press; drop(); if (p) liftedAt = Date.now(); if (e.cancelable) e.preventDefault(); // or the browser presses too, and it presses whatever is there by now
    const b = p && liftedAt - p.at < REST && (p.button.isConnected ? p.button : find(p.x, p.y));
    // Only the same button, still on screen, and still saying the same. Other words can mean another job: Settings turns into the mic when a call starts.
    if (b && b.offsetWidth && b.id === p.button.id && b.textContent === p.says) b.click();
  }

  const listen = (name, job) => document.addEventListener(name, job, { capture: true, passive: true });
  listen('touchstart', land); listen('touchmove', move); listen('pointercancel', drop); // the last one means the browser took the finger over, to scroll
  document.addEventListener('click', e => { if (e.isTrusted && Date.now() - liftedAt < 700) { e.stopImmediatePropagation(); e.preventDefault(); } }, true); // in case the browser presses all the same: a second press could unmute you
  listen('scroll', e => { list = e.target; movedAt = Date.now(); if (press && list.contains(press.button)) drop(); });
})();
