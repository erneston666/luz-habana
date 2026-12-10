import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../dist/', import.meta.url);
const paths = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => entry.parentPath.slice(root.pathname.length) + '/' + entry.name)
  .map(path => path.replace(/^\//, ''))
  .filter(path => !path.endsWith('.map') && path !== 'sw.js' && !path.split('/').some(part => part.startsWith('.')))
  .sort();
const hash = createHash('sha256');
for (const path of paths) hash.update(path).update(await readFile(new URL(path, root)));

const assets = paths.map(path => {
  const url = '/' + path.split('/').map(encodeURIComponent).join('/');
  return url === '/index.html' ? '/' : url.replace(/\.html$/, '');
});
const version = hash.digest('hex').slice(0, 16);
const worker = await readFile(new URL('service-worker.js', import.meta.url), 'utf8');
await writeFile(new URL('sw.js', root), worker
  .replace('/* BUILD_VERSION */ null', JSON.stringify(version))
  .replace('/* BUILD_ASSETS */ []', JSON.stringify(assets)));
console.log('PWA ' + version + ' · ' + assets.length + ' recursos disponibles sin conexión');
