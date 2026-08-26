const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const UPSTREAM = (process.env.ALLIANCE_API_BASE_URL || '').replace(/\/$/, '');
const ROOT = __dirname;
const users = new Map();
const tokens = new Map();

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1_000_000) req.destroy(); });
    req.on('end', () => { try { resolve(body ? JSON.parse(body) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function tokenFrom(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}
async function proxyApi(req, res) {
  const url = UPSTREAM + req.url;
  const headers = { ...req.headers };
  delete headers.host; delete headers['content-length'];
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  try {
    const r = await fetch(url, { method: req.method, headers, body, redirect: 'manual' });
    const outHeaders = {};
    r.headers.forEach((v, k) => {
      if (!['content-encoding','transfer-encoding','connection'].includes(k.toLowerCase())) outHeaders[k] = v;
    });
    res.writeHead(r.status, outHeaders);
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    json(res, 502, { error: 'upstream_unreachable', message: String(e.message || e) });
  }
}
async function mockApi(req, res) {
  const u = new URL(req.url, 'http://localhost');
  const p = u.pathname;
  let body = {};
  if (req.method !== 'GET') {
    try { body = await readBody(req); } catch { return json(res, 400, { error: 'invalid_json' }); }
  }
  if (p === '/api/auth/register' && req.method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !body.password) return json(res, 400, { error: 'email_and_password_required' });
    if (users.has(email)) return json(res, 409, { error: 'user_exists' });
    const user = { id: crypto.randomUUID(), name: body.name || body.fullName || 'Jogador', email, balance: 0 };
    users.set(email, { ...user, password: String(body.password) });
    const token = crypto.randomBytes(24).toString('hex'); tokens.set(token, email);
    return json(res, 201, { success: true, token, accessToken: token, user });
  }
  if (p === '/api/auth/login' && req.method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const user = users.get(email);
    if (!user || String(body.password || '') !== user.password) return json(res, 401, { error: 'invalid_credentials' });
    const token = crypto.randomBytes(24).toString('hex'); tokens.set(token, email);
    const { password, ...safe } = user;
    return json(res, 200, { success: true, token, accessToken: token, user: safe });
  }
  if (p === '/api/auth/me' && req.method === 'GET') {
    const email = tokens.get(tokenFrom(req));
    const user = email && users.get(email);
    if (!user) return json(res, 401, { error: 'unauthorized' });
    const { password, ...safe } = user;
    return json(res, 200, { success: true, user: safe });
  }
  if (p === '/api/game/zumbla/start' && req.method === 'POST') {
    return json(res, 200, { success: true, roundId: crypto.randomUUID(), balance: 0, mode: 'local-test' });
  }
  if (p === '/api/game/zumbla/telemetry' && req.method === 'POST') return json(res, 200, { success: true });
  if (p === '/api/game/zumbla/settle' && req.method === 'POST') return json(res, 200, { success: true, balance: Number(body.balance || 0) });
  if (p === '/api/charges' && req.method === 'POST') {
    return json(res, 200, { success: true, mode: 'local-test', status: 'PENDING', id: crypto.randomUUID(), pix: { code: 'PIX-LOCAL-TEST' } });
  }
  return json(res, 404, { error: 'not_found', path: p, mode: 'local-test' });
}
function serveStatic(req, res) {
  const u = new URL(req.url, 'http://localhost');
  let pathname = decodeURIComponent(u.pathname);
  if (pathname === '/') pathname = '/index.html';
  const full = path.resolve(ROOT, '.' + pathname);
  if (!full.startsWith(path.resolve(ROOT))) return json(res, 403, { error: 'forbidden' });
  fs.stat(full, (err, stat) => {
    if (err) return json(res, 404, { error: 'not_found', path: pathname });
    const file = stat.isDirectory() ? path.join(full, 'index.html') : full;
    fs.readFile(file, (e, data) => {
      if (e) return json(res, 404, { error: 'not_found', path: pathname });
      res.writeHead(200, { 'content-type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(data);
    });
  });
}

http.createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) {
    if (UPSTREAM) return proxyApi(req, res);
    return mockApi(req, res);
  }
  serveStatic(req, res);
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Zumbla: http://localhost:${PORT}`);
  console.log(UPSTREAM ? `API proxy: ${UPSTREAM}` : 'API: modo local de teste (cadastro/login em memoria)');
});
