import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import './build.mjs';
import { networkInterfaces } from 'node:os';

const { default: worker } = await import('../dist/server/index.js');
const port = Number(process.env.PORT || 4173);
const host = process.env.LUZ_HABANA_HOST || '127.0.0.1';
createServer(async (req, res) => {
  try {
    const response = await worker.fetch(new Request('http://localhost:' + port + (req.url || '/'), { method: req.method }));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(res);
    else res.end();
  } catch {
    res.writeHead(500).end('Error al servir Luz Habana');
  }
}).listen(port, host, () => {
  console.log('Local: http://localhost:' + port);
  if (host === '0.0.0.0') {
    for (const address of Object.values(networkInterfaces()).flat()) {
      if (address.family === 'IPv4' && !address.internal) console.log('Red local: http://' + address.address + ':' + port);
    }
  }
});
