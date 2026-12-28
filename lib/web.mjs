// Serves the page on 127.0.0.1. The per-run key keeps other web pages on this Mac from sending commands.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { BadRequest } from './controller.mjs';

const WEB = path.join(import.meta.dirname, '../web'), FONT = '/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf';
const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };

export function createWeb({ controller, log = () => {} }) {
  const key = crypto.randomBytes(18).toString('base64url'); let art = null, artVersion = 0;

  const server = http.createServer(async (q, r) => {
    const end = (code, body = '') => { r.statusCode = code; r.end(body); };
    if (q.headers.host !== `127.0.0.1:${server.address().port}`) return end(403); // blocks DNS rebinding
    const u = new URL(q.url, 'http://127.0.0.1'), file = q.method === 'GET' && Object.hasOwn(FILES, u.pathname) && FILES[u.pathname];
    if (file) { r.setHeader('content-type', file[1]); r.setHeader('cache-control', 'no-store'); return end(200, fs.readFileSync(path.join(WEB, file[0]))); }
    if (u.pathname === '/din.ttf') return fs.createReadStream(FONT).on('error', () => end(404)).pipe(r);

    const given = q.headers['x-key'] ?? u.searchParams.get('k');
    if (given !== key) return end(403);
    if (u.pathname === '/art') { if (!art) return end(404); r.setHeader('content-type', art[0] === 0x89 ? 'image/png' : 'image/jpeg'); return end(200, art); }
    if (u.pathname === '/events') {
      r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      const send = s => r.write(`data: ${s}\n\n`); send(JSON.stringify(controller.state));
      q.on('close', controller.subscribe(send)); return;
    }
    if (u.pathname === '/do' && q.method === 'POST' && q.headers['x-key'] === key) { // header only: other sites cannot set it
      let body = ''; for await (const c of q) if ((body += c).length > 2000) return end(413);
      r.setHeader('content-type', 'application/json');
      try { return end(200, JSON.stringify({ ok: await controller.run(JSON.parse(body)) })); }
      catch (e) { const bad = e instanceof BadRequest || e instanceof SyntaxError; if (!bad) log('action failed:', e.message); return end(bad ? 400 : 500, '{"ok":false}'); }
    }
    end(404);
  });

  return {
    server, key,
    listen: port => new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', ok)),
    // A new address each run, so a restart always reloads the page with the new key.
    page: () => `http://127.0.0.1:${server.address().port}/?run=${key.slice(0, 6)}#${key}`,
    setMedia({ art: picture, ...media }) { if (picture !== undefined) { art = picture ? Buffer.from(picture, 'base64') : null; artVersion++; } controller.setMedia({ ...media, art: art ? artVersion : 0 }); },
    close() { server.closeAllConnections(); return new Promise(ok => server.close(ok)); },
  };
}
