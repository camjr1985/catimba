'use strict';
const realSafari = process.env.CUX_REAL_SAFARI === '1';
require('./remote-only.cjs')({ platform: realSafari ? 'macOS' : 'Linux' });
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
if (!process.env.CATIMBA_SOURCE_DIR) throw new Error('CATIMBA_SOURCE_DIR must identify the separate read-only source checkout.');
const root = fs.realpathSync(process.env.CATIMBA_SOURCE_DIR);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.cjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2' };
http.createServer((req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (pathname.split('/').some(part => part.startsWith('.'))) throw new Error('hidden path');
    const requested = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    let file = fs.realpathSync(requested);
    if (fs.statSync(file).isDirectory()) file = fs.realpathSync(path.join(file, 'index.html'));
    if (!file.startsWith(root + path.sep) || !types[path.extname(file)] || !fs.statSync(file).isFile()) throw new Error('outside public source');
    res.writeHead(200, { 'Content-Type': types[path.extname(file)], 'Cache-Control': 'no-store' });
    if (req.method === 'HEAD') res.end();
    else if (realSafari && file === path.join(root, 'index.html')) {
      // WebDriver has no Playwright route API; this equivalent fixture is injected into the HTTP representation only.
      const fixture = require('./safari-fixture.cjs')();
      res.end(fs.readFileSync(file, 'utf8').replace('</head>', fixture + '</head>'));
    } else fs.createReadStream(file).pipe(res);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(8765, '127.0.0.1', () => console.log('Read-only QA source: ' + root));
