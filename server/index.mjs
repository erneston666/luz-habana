import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const upstream = 'https://hl.dmcaribe.com';
const destinations = new Map([
  ['/api/avisos', '/api/v1/feed/hab'],
  ['/api/circuitos', '/api/v1/map/hab/habana_circuitos.geojson'],
]);
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2',
};
let activeUpstream = 0;

function reply(res, status, message) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end(message);
}

function destinationFor(url) {
  const target = new URL(destinations.get(url.pathname), upstream);
  if (url.pathname !== '/api/avisos') return target;
  const since = url.searchParams.get('since');
  const epoch = url.searchParams.get('epoch');
  if (since !== null && !/^\d{1,15}$/.test(since)) throw new Error('Invalid cursor');
  if (epoch !== null && !/^[A-Za-z0-9_-]{1,64}$/.test(epoch)) throw new Error('Invalid epoch');
  if (since !== null) target.searchParams.set('since', since);
  if (epoch !== null) target.searchParams.set('epoch', epoch);
  return target;
}

async function relay(req, res, url) {
  let target;
  try { target = destinationFor(url); }
  catch { return reply(res, 400, 'Cursor inválido'); }
  if (activeUpstream >= 12) return reply(res, 503, 'La fuente está ocupada. Intenta de nuevo en unos minutos.');
  activeUpstream += 1;
  const client = new AbortController();
  const gone = () => { if (!res.writableFinished) client.abort(); };
  res.once('close', gone);
  try {
    const response = await fetch(target, {
      method: req.method, headers: { accept: 'application/json' }, redirect: 'error',
      signal: AbortSignal.any([AbortSignal.timeout(20_000), client.signal]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return reply(res, 502, 'La fuente de datos no respondió correctamente.');
    }
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    if (response.body) await pipeline(Readable.fromWeb(response.body), res);
    else res.end();
  } catch {
    if (!res.headersSent && !res.destroyed) reply(res, 503, 'No se pudo consultar la fuente. Intenta en unos minutos.');
    else if (!res.destroyed) res.destroy();
  } finally {
    res.removeListener('close', gone);
    activeUpstream -= 1;
  }
}

async function staticFile(req, res, url) {
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { return reply(res, 400, 'Ruta inválida'); }
  if (pathname.includes('\0') || pathname.split('/').some(part => part.startsWith('.'))) return reply(res, 404, 'Página no encontrada');
  const file = resolve(root, '.' + pathname);
  if (!file.startsWith(root.endsWith(sep) ? root : root + sep) && file !== resolve(root)) return reply(res, 404, 'Página no encontrada');
  const candidates = pathname === '/' ? [resolve(root, 'index.html')] : [file, file + '.html', resolve(file, 'index.html')];
  for (const candidate of candidates) {
    const info = await stat(candidate).catch(() => null);
    if (!info?.isFile()) continue;
    const type = mime[extname(candidate)] ?? 'application/octet-stream';
    res.writeHead(200, {
      'content-type': type,
      'content-length': info.size,
      'cache-control': pathname.startsWith('/_expo/static/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (req.method === 'HEAD') res.end();
    else await pipeline(createReadStream(candidate), res);
    return;
  }
  reply(res, 404, 'Página no encontrada');
}

const port = Number(process.env.PORT || 4173);
const host = process.env.LUZ_HABANA_HOST || '127.0.0.1';
const server = createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  res.setHeader('permissions-policy', 'geolocation=(self)');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    return reply(res, 405, 'Método no permitido');
  }
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/healthz') return reply(res, 200, 'ok');
    if (destinations.has(url.pathname)) return await relay(req, res, url);
    await staticFile(req, res, url);
  } catch {
    if (!res.headersSent && !res.destroyed) reply(res, 500, 'No se pudo abrir la página.');
    else if (!res.destroyed) res.destroy();
  }
});
server.listen(port, host, () => console.log('Luz Habana · http://' + host + ':' + port));
