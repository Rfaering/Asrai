import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('./dist', import.meta.url));
const types = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

export async function preview({ port = 0, basePath = '/' } = {}) {
  await stat(resolve(dist, 'index.html'));
  const server = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, 'http://localhost');
      const relative = decodeURIComponent(pathname.slice(basePath.length));
      const path = resolve(dist, `./${relative}${pathname.endsWith('/') ? 'index.html' : ''}`);
      if (pathname.startsWith(basePath) && path.startsWith(dist + sep) && (await stat(path)).isFile()) {
        response.writeHead(200, {
          'Content-Type': types[extname(path)] ?? 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
        });
        createReadStream(path).on('error', () => response.destroy()).pipe(response);
        return;
      }
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code) && !(error instanceof URIError)) {
        response.writeHead(500).end('Could not serve the website.');
        return;
      }
    }
    response.writeHead(404).end('Not found.');
  });
  await new Promise((ready, fail) => server.once('error', fail).listen(port, '127.0.0.1', ready));
  return { server, url: `http://127.0.0.1:${server.address().port}${basePath}` };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await preview({ port: Number(process.env.PORT ?? 4173) });
  console.log(`Preview at ${url}`);
}
