import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function servePreview(port) {
  const files = new Map([
    ['/', new URL('./index.html', import.meta.url)],
    ['/handoff.mjs', new URL('./handoff.mjs', import.meta.url)],
    ['/evidence/handoff.mp4', new URL('./evidence/handoff.mp4', import.meta.url)],
  ]);
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const engineModule = /^\/src\/[a-z-]+\.mjs$/.test(pathname);
    const file = engineModule ? new URL(`../../..${pathname}`, import.meta.url) : files.get(pathname);
    if (!file) return response.writeHead(404).end();
    try {
      const body = await readFile(file);
      const type = pathname === '/' ? 'text/html' : pathname.endsWith('.mjs') ? 'text/javascript' : 'video/mp4';
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/`;
  return { url, close: () => new Promise((done, fail) => server.close(error => error ? fail(error) : done())) };
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const { url } = await servePreview(process.argv[2] ? Number(process.argv[2]) : 4176);
  console.log(`Handoff preview at ${url}`);
}
