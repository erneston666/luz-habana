import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const project = new URL('../', import.meta.url);
const types = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8', png: 'image/png',
  webmanifest: 'application/manifest+json; charset=utf-8',
};
const assets = {};
const hash = createHash('sha256');
for (const name of (await readdir(new URL('public/', project))).sort()) {
  const extension = name.split('.').at(-1);
  if (!types[extension]) continue;
  const bytes = await readFile(new URL('public/' + name, project));
  const binary = extension === 'png';
  assets['/' + name] = [types[extension], bytes.toString(binary ? 'base64' : 'utf8'), binary];
  hash.update(name).update(bytes);
}
assets['/sw.js'][1] = assets['/sw.js'][1].replace('BUILD_VERSION', hash.digest('hex').slice(0, 16));
const source = await readFile(new URL('src/worker.js', project), 'utf8');
await mkdir(new URL('dist/server/', project), { recursive: true });
await writeFile(new URL('dist/server/index.js', project), source + '\nexport default worker(' + JSON.stringify(assets) + ');\n');
