import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

// Load .env into process.env (no dotenv dependency needed)
try {
  const env = readFileSync(join(ROOT, '.env'), 'utf8');
  for (const line of env.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = val;
  }
} catch { /* no .env file, that's fine */ }

const API_DIR = join(ROOT, 'api');

const ROUTES = {
  'POST /api/room/create': () => import(join(API_DIR, 'room/create.js')),
  'POST /api/room/join': () => import(join(API_DIR, 'room/join.js')),
  'POST /api/room/authorize': () => import(join(API_DIR, 'room/authorize.js')),
  'POST /api/room/start-capture': () => import(join(API_DIR, 'room/start-capture.js')),
  'GET /api/cleanup': () => import(join(API_DIR, 'cleanup.js')),
};

function parseBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString();
      try { resolve(JSON.parse(raw)); } catch { resolve(raw); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const method = req.method;
  const url = new URL(req.url, `http://${req.headers.host}`);
  const key = `${method} ${url.pathname}`;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const route = ROUTES[key];
  if (!route) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  try {
    const mod = await route();
    const body = method === 'POST' ? await parseBody(req) : undefined;
    const fakeReq = { method, headers: req.headers, body, url: req.url };
    const fakeRes = {
      status(code) { this._code = code; return this; },
      json(data) {
        res.writeHead(this._code || 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      },
      setHeader(k, v) { res.setHeader(k, v); return this; },
    };
    await mod.default(fakeReq, fakeRes);
  } catch (err) {
    console.error(`[dev-api] ${key} error:`, err.message);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Internal error' }));
  }
});

const PORT = process.env.API_PORT || 3001;
server.listen(PORT, '127.0.0.1', () => {
  console.log(`[dev-api] API server running on http://127.0.0.1:${PORT}`);
});
