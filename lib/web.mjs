// Serves the page on 127.0.0.1. The per-run key keeps other web pages on this Mac from sending commands.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { BadRequest, THEMES } from './controller.mjs';
import { isArtUrl } from './spotify.mjs';
import platform from './platform.mjs';

const WEB = path.join(import.meta.dirname, '../web');
const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript'], '/touch.js': ['touch.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/themes.css': ['themes.css', 'text/css'], '/spotify/setup': ['spotify.html', 'text/html; charset=utf-8'] };

export function createWeb({ controller, spotify = null, fetch = globalThis.fetch, log = () => {} }) {
  const key = crypto.randomBytes(18).toString('base64url'); let art = null, artVersion = 0, cover = {};

  const themed = html => html.replace('<html lang="en"', `$& data-theme="${controller.state.theme}"`); // so the first paint is already the right color

  const server = http.createServer(async (q, r) => {
    const end = (code, body = '') => { r.statusCode = code; r.end(body); };
    if (q.headers.host !== `127.0.0.1:${server.address().port}`) return end(403); // blocks DNS rebinding
    const u = new URL(q.url, 'http://127.0.0.1'), file = q.method === 'GET' && Object.hasOwn(FILES, u.pathname) && FILES[u.pathname];
    if (file) { r.setHeader('content-type', file[1]); r.setHeader('cache-control', 'no-store'); const body = fs.readFileSync(path.join(WEB, file[0]), 'utf8'); return end(200, file[0].endsWith('.html') ? themed(body) : body); }
    if (u.pathname === '/icon.png' || u.pathname === '/logo.svg') {
      const icon = u.pathname === '/icon.png', dark = THEMES[controller.state.theme] === 'dark'; r.setHeader('content-type', icon ? 'image/png' : 'image/svg+xml'); r.setHeader('cache-control', 'no-store');
      return fs.createReadStream(path.join(WEB, '../brand', icon ? 'icon-192.png' : dark ? 'VibeThing-reverse.svg' : 'VibeThing.svg')).on('error', () => end(404)).pipe(r);
    }
    if (u.pathname === '/din.ttf') return fs.createReadStream(platform.font).on('error', () => end(404)).pipe(r);

    if (u.pathname === '/spotify/callback' && spotify) { // Spotify sends the browser here. The one-time state value proves we asked.
      const problem = await spotify.finishSignIn(Object.fromEntries(u.searchParams)); r.setHeader('content-type', 'text/html; charset=utf-8'); r.setHeader('referrer-policy', 'no-referrer');
      return end(problem ? 400 : 200, themed(`<!doctype html><html lang="en" class="mac"><meta charset="utf-8"><title>Spotify</title><link rel="stylesheet" href="/themes.css"><link rel="stylesheet" href="/style.css"><body class="mac"><h1>${problem ? 'Spotify is not connected' : 'Spotify is connected'}</h1><p>${problem ? problem.replace(/[<&]/g, '') : 'You can close this tab.'}</p>`));
    }

    const given = q.headers['x-key'] ?? u.searchParams.get('k');
    if (given !== key) return end(403);
    if (u.pathname === '/art') { if (!art) return end(404); r.setHeader('content-type', art[0] === 0x89 ? 'image/png' : 'image/jpeg'); return end(200, art); }
    if (u.pathname === '/cover') { // the Car Thing has no internet, so the Mac fetches Spotify's album art for it
      const url = controller.state.spotify.track?.art; if (!isArtUrl(url)) return end(404);
      try { if (cover.url !== url) { const a = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!a.ok) return end(502); cover = { url, type: a.headers.get('content-type'), body: Buffer.from(await a.arrayBuffer()) }; } } catch { return end(502); }
      r.setHeader('content-type', cover.type || 'image/jpeg'); return end(200, cover.body);
    }
    if (u.pathname === '/events') {
      r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      const send = s => r.write(`data: ${s}\n\n`); send(JSON.stringify(controller.state));
      const beat = setInterval(() => r.write('event: beat\ndata: 1\n\n'), 5000), leave = controller.subscribe(send); // the page notices when these stop
      q.on('close', () => { clearInterval(beat); leave(); }); return;
    }
    if (u.pathname === '/do' && q.method === 'POST' && q.headers['x-key'] === key) { // header only: other sites cannot set it
      let body = ''; for await (const c of q) if ((body += c).length > 2000) return end(413);
      r.setHeader('content-type', 'application/json');
      try { return end(200, JSON.stringify(await controller.run(JSON.parse(body)))); }
      catch (e) { const bad = e instanceof BadRequest || e instanceof SyntaxError; if (!bad) log('action failed:', e.message); return end(bad ? 400 : 500, '{"ok":false}'); }
    }
    end(404);
  });

  return {
    server, key,
    listen: port => new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', ok)),
    // A new address each run, so a restart always reloads the page with the new key.
    page: () => `http://127.0.0.1:${server.address().port}/?run=${key.slice(0, 6)}#${key}`,
    setupPage: () => `http://127.0.0.1:${server.address().port}/spotify/setup#${key}`,
    setMedia({ art: picture, ...media }) { if (picture !== undefined) { art = picture ? Buffer.from(picture, 'base64') : null; artVersion++; } controller.setMedia({ ...media, art: art ? artVersion : 0 }); },
    close() { server.closeAllConnections(); return new Promise(ok => server.close(ok)); },
  };
}
