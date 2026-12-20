import { createServer } from 'node:http';
import type { Engine } from './engine.js';
import { MAX_BYTES } from './model.js';

/** Opt-in loopback adapter. Accept bytes, never a filesystem path or remote URL. */
export function serve(engine: Engine, port: number) {
  const host = '127.0.0.1';
  let active = 0;
  const server = createServer({ requestTimeout: 30000, headersTimeout: 10000 }, async (req, res) => {
    const send = (code: number, result: unknown) => {
      res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(result));
    };
    if (req.headers.host !== host + ':' + req.socket.localPort || req.headers.origin)
      return send(403, { error: 'local_clients_only' });
    if (req.method === 'GET' && req.url === '/health') return send(200, { ruleVersion: engine.version });
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://127.0.0.1');
    } catch {
      return send(400, { error: 'invalid_request' });
    }
    if (req.method !== 'POST' || url.pathname !== '/v1/credit') return send(404, { error: 'not_found' });
    const type = req.headers['content-type']?.split(';')[0];
    if (
      !['application/octet-stream', 'image/jpeg', 'image/webp', 'image/tiff', 'image/png'].includes(
        type ?? '',
      )
    )
      return send(415, { error: 'expected_image_bytes' });
    if (Number(req.headers['content-length']) > MAX_BYTES) return send(413, { error: 'too_large' });
    if (active >= 2) return send(429, { error: 'busy' });
    active++;
    try {
      let size = 0;
      const data: Buffer[] = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BYTES) return send(413, { error: 'too_large' });
        data.push(chunk);
      }
      const result = engine.analyze(Buffer.concat(data, size), url.searchParams.get('name') ?? 'image');
      send(
        result.reasons.includes('invalid_file') || result.reasons.includes('parser_error') ? 422 : 200,
        result,
      );
    } catch {
      send(400, { error: 'invalid_request' });
    } finally {
      active--;
    }
  });
  server.on('error', (err) => {
    console.error(err.message);
    process.exitCode = 2;
  });
  server.listen(port, host, () => {
    const addr = server.address();
    if (addr && typeof addr === 'object') console.log('http://' + host + ':' + addr.port);
  });
  return server;
}
