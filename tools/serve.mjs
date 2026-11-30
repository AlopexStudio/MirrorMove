// Tiny static server for local development: `node tools/serve.mjs [port]`
import { createServer } from 'node:http';
import { createReadStream, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.argv[2]) || 5173;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.mp4': 'video/mp4', '.webm': 'video/webm', '.ico': 'image/x-icon',
};

createServer((req, res) => {
  // Dev helper for chart authors: POST /__dev/save-chart?name=<slug> with chart JSON → charts/<slug>.mirrormove.json
  if (req.method === 'POST' && req.url.startsWith('/__dev/save-chart')) {
    const name = new URL(req.url, 'http://x').searchParams.get('name') || '';
    if (!/^[a-z0-9-]{1,80}$/.test(name)) { res.writeHead(400).end('bad name'); return; }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 20e6) req.destroy(); });
    req.on('end', () => {
      try {
        const chart = JSON.parse(body);
        if (chart.format !== 'mirrormove-chart') throw new Error('not a chart');
        writeFileSync(join(root, 'charts', `${name}.mirrormove.json`), JSON.stringify(chart));
        res.writeHead(200).end('saved');
      } catch (e) { res.writeHead(400).end(String(e.message)); }
    });
    return;
  }
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = normalize(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
  let st;
  try { st = statSync(file); if (st.isDirectory()) { file = join(file, 'index.html'); st = statSync(file); } }
  catch { res.writeHead(404).end('Not found'); return; }
  const headers = { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (range) {
    const start = range[1] ? Number(range[1]) : st.size - Number(range[2]);
    const end = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
    createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    createReadStream(file).pipe(res);
  }
}).listen(port, '127.0.0.1', () => console.log(`Mirror Move: http://localhost:${port}`));
