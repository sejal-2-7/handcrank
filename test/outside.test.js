import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { EXAMPLES } from '../web/examples.js';
import { makeServer } from '../src/server/server.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const server = makeServer();
let port = 0;
before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  port = typeof address === 'object' && address ? address.port : 0;
});
after(() => server.close());

/** A plain request, because fetch tidies up bad addresses. @param {string} path @param {{ method?: string, host?: string }} [options] @returns {Promise<{ status: number, text: string, headers: import('node:http').IncomingHttpHeaders }>} */
const ask = (path, { method = 'GET', host = `127.0.0.1:${port}` } = {}) =>
  new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, method, headers: { Host: host } }, (response) => {
      let text = '';
      response.on('data', (d) => (text += d)).on('end', () => resolve({ status: response.statusCode ?? 0, text, headers: response.headers }));
    }).on('error', reject).end();
  });

/** @param {string[]} args @returns {Promise<{ code: number, out: string, err: string }>} */
const run = (...args) =>
  new Promise((resolve) => execFile(process.execPath, [join(root, 'src/cli.js'), ...args], (error, out, err) => resolve({ code: typeof error?.code === 'number' ? error.code : 0, out, err })));

test('serves the page, with strict rules about what it may load', async () => {
  const page = await ask('/');
  assert.equal(page.status, 200);
  assert.match(page.text, /<title>Handcrank<\/title>/);
  assert.match(String(page.headers['content-security-policy']), /default-src 'none'/);
  assert.equal((await ask('/src/plan/design.js')).status, 200);
  assert.equal((await ask('/', { method: 'HEAD' })).text, '');
});

test('serves nothing else, to nobody else', async () => {
  for (const path of ['/package.json', '/scripts/bench.js', '/src/../scripts/bench.js', '/test/gears.test.js', '/src/../package.json', '/web/%2e%2e/package.json', '/src/..%2fpackage.json', '/.git/config', '/web', '/web/nothing.js', '/%zz', '/src/%00.js']) {
    assert.equal((await ask(path)).status, 404, path);
  }
  assert.equal((await ask('/', { host: 'example.com' })).status, 421);
  assert.equal((await ask('/', { method: 'POST' })).status, 405);
});

test('the examples on the page are the ones in the folder', async () => {
  for (const [i, name] of ['shop-window', 'two-speed-fan', 'three-speeds', 'clock', 'moons'].entries()) {
    assert.deepEqual(JSON.parse(await readFile(join(root, `examples/${name}.json`), 'utf8')), EXAMPLES[i]);
  }
});

test('the command line makes a machine, tests it and explains it', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'handcrank-'));
  try {
    const wish = join(root, 'examples/two-speed-fan.json');
    const pdf = join(folder, 'fan.pdf');
    assert.match((await run('make', wish, '--out', pdf)).out, /8 gears on 5 sticks/);
    assert.match((await run('check', pdf, wish)).out, /Nothing jams\.[^]*Fan, slow: one turn for 3 of the handle/);
    assert.match((await run('why', wish)).out, /Fan, fast:/);
    const other = await run('check', pdf, join(root, 'examples/clock.json'));
    assert.equal(other.code, 1);
    assert.match(other.err, /There is no hand for "Minutes"/);
    const junk = join(folder, 'junk.pdf');
    await writeFile(junk, 'hello');
    assert.match((await run('check', junk, wish)).err, /not a set of sheets/);
  } finally {
    await rm(folder, { recursive: true });
  }
});

test('mistakes on the command line are explained', async () => {
  for (const [args, why] of /** @type {const} */ ([[['dance'], /no command called "dance"/], [['make'], /Which wish/], [['make', 'nowhere.json'], /could not be read/], [['make', '--colour'], /--colour/], [['serve', '--port', 'x'], /whole number/]])) {
    const { code, err } = await run(...args);
    assert.equal(code, 1);
    assert.match(err, why);
    assert.doesNotMatch(err, /\n\s+at /);
  }
});
