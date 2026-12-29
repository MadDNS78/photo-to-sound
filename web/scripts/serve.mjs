import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const preview = Boolean(process.argv[2]);
const design = preview ? null : await import('./render.mjs');
const render = design?.createRenderer({ development: true });
const root = resolve(process.argv[2] || '.');
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wav': 'audio/wav' };

http.createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = resolve(root, '.' + (path.endsWith('/') ? path + 'index.html' : path));
    if (!file.startsWith(root + sep)) throw new Error('Invalid path');
    let body;
    if (render && ['/index.html', '/lab.html', '/listen.html', '/'].includes(path)) {
      body = render(path === '/' ? 'index.html' : path.slice(1));
    } else {
      body = await readFile(design && path === '/assets/inter.woff2' ? design.font : file);
    }
    response.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    response.end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(Number(process.env.PORT || 4173), '127.0.0.1', () => {
  console.log('SoundScape listening on http://127.0.0.1:' + (process.env.PORT || 4173));
});
