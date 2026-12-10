'use strict';
// Dependency-free localhost launcher for the existing NEKSUS web frontends.
// No credentials, database connections, or test drivers are created.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const host = '127.0.0.1';
const port = Number(process.env.NEKSUS_LOCAL_PORT || 8765);
const base = __dirname;
const frontend = path.join(base, 'frontend', 'index.html');
const control = path.join(base, 'control', 'index.html');

if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  console.error('NEKSUS_LOCAL_PORT must be a port from 1024 to 65535.');
  process.exit(1);
}
for (const p of [frontend, control]) {
  if (!fs.existsSync(p)) {
    console.error('Missing required file:', p);
    process.exit(1);
  }
}

const app = http.createServer((req, res) => {
  const rawPath = String(req.url || '/').split('?')[0];
  const prefix = rawPath.startsWith('/control/') || rawPath === '/control' ? 'control' : 'frontend';
  const roots = ['/index.html', '/', '/frontend', '/frontend/', '/control', '/control/'];
  if (rawPath === '/control' || rawPath === '/frontend') {
    res.writeHead(302, {Location: rawPath + '/'});
    res.end();
    return;
  }
  const name = roots.includes(rawPath) ? 'index.html' : rawPath.replace(/^\/(?:control\/|frontend\/)?/, '');
  const assets = new Set(['index.html', 'dealer-mark.svg', 'dealer.css', 'console.css', 'operator.css', 'operator.js',
    'log-editor.js', 'log-data.js', 'sample-fleet.js', 'dealer.js']);
  const allowed = prefix === 'control' ? name === 'index.html' || name === 'dealer-mark.svg' : assets.has(name);
  if (!allowed) {
    res.writeHead(404, {'Content-Type':'text/plain; charset=utf-8'});
    res.end('Not found');
    return;
  }
  const filepath = path.join(base, prefix, name);
  const mime = {'.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
    '.js':'text/javascript; charset=utf-8', '.svg':'image/svg+xml'};
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }
  const stream = fs.createReadStream(filepath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end('Unable to open HTML file');
  });
  res.writeHead(200, {
    'Content-Type': mime[path.extname(filepath)],
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  });
  if (req.method === 'HEAD') {
    stream.destroy();
    res.end();
  } else {
    stream.pipe(res);
  }
});

function openBrowser(url) {
  if (process.env.NEKSUS_OPEN_BROWSER !== '1') return;
  try {
    let cmd, args;
    if (process.platform === 'win32') {
      cmd = 'cmd.exe';
      args = ['/c', `start "" "${url}"`];
    } else if (process.platform === 'darwin') {
      cmd = 'open'; args = [url];
    } else {
      cmd = 'xdg-open'; args = [url];
    }
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch (err) { /* opening a browser is optional */ }
}

app.on('error', err => {
  console.error(`Unable to start localhost server: ${err.message}`);
  process.exit(1);
});
app.listen(port, host, () => {
  console.log(`\nDealer ELD    http://${host}:${port}/`);
  console.log(`Dealer ELD Control http://${host}:${port}/control/`);
  console.log('Frontend running locally. API is still hosted on Render.');
  console.log('Press Ctrl+C to stop.\n');
  openBrowser(`http://${host}:${port}/`);
});
