/**
 * Serves the page to this computer only. It can read the files of the page
 * and nothing else, and it never writes.
 */

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** The page shares the engine's own modules, so these two folders are open. */
const OPEN = ['web', 'src'];

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-cache',
};

export function makeServer() {
  const server = createServer(async (request, response) => {
    /** @param {number} status @param {string} text */
    const say = (status, text) => {
      response.writeHead(status, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(request.method === 'HEAD' ? undefined : text);
    };
    // Another site could point its own name at this computer. Only our names are answered.
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host ?? '')) return say(421, 'Wrong host');
    if (request.method !== 'GET' && request.method !== 'HEAD') return say(405, 'Only reading is allowed');

    const file = fileFor(request.url ?? '/');
    if (!file) return say(404, 'Not found');
    try {
      const body = await readFile(file);
      response.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch {
      say(404, 'Not found');
    }
  });
  return server;
}

/**
 * Turns an address into a file inside one of the open folders.
 * @param {string} url
 * @returns {string | undefined}
 */
export function fileFor(url) {
  let path;
  try {
    path = decodeURIComponent(url.split(/[?#]/)[0] ?? '');
  } catch {
    return undefined;
  }
  if (path === '/') path = '/web/index.html';
  if (path.includes('\0') || path.includes('\\')) return undefined;
  const file = join(ROOT, path);
  const inside = OPEN.some((folder) => file.startsWith(join(ROOT, folder) + sep));
  return inside && extname(file) in TYPES ? file : undefined;
}
