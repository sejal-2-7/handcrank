#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { checkSheets } from './check/check.js';
import { design } from './plan/design.js';
import { writePdf } from './print/pdf.js';
import { drawPages } from './print/sheets.js';
import { makeServer } from './server/server.js';
import { count, plain, tellSize, tellWhy, tellWish } from './view/tell.js';
import { readWish } from './wish/wish.js';

const HELP = `Handcrank: say what should move, get gears you can cut from cardboard

  handcrank serve                            open the workshop on http://127.0.0.1:4400
  handcrank make examples/clock.json         work out a machine and print its sheets to a PDF
  handcrank check clock.pdf examples/clock.json
                                             build it again from the printed sheets, and turn the handle
  handcrank why examples/clock.json          say in plain words why it works

Options:
  --out my.pdf     where to write the sheets
  --port 4400      for serve
`;

const { values, positionals } = readArguments();
const [command = 'help', first, second] = positionals;

try {
  if (values.help || command === 'help') console.log(HELP);
  else if (command === 'serve') serve();
  else if (command === 'make') await make();
  else if (command === 'check') await check();
  else if (command === 'why') await why();
  else fail(`There is no command called "${command}". Try: handcrank help`);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

function readArguments() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: { out: { type: 'string' }, port: { type: 'string', default: '4400' }, help: { type: 'boolean', short: 'h', default: false } },
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

/** @param {string | undefined} file */
async function wishFrom(file) {
  if (!file) throw new Error('Which wish? For example: examples/clock.json');
  let given;
  try {
    given = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file} could not be read: ${error instanceof Error ? error.message : error}`);
  }
  return readWish(given);
}

async function make() {
  const wish = await wishFrom(first);
  const machine = design(wish);
  const pages = drawPages(machine);
  const out = values.out ?? `${basename(String(first), '.json')}.pdf`;
  await writeFile(out, await writePdf(pages, wish));
  console.log(`${wish.title}: ${tellSize(machine, pages.length)}.\nWrote ${out}`);
}

async function check() {
  if (!first || !second) throw new Error('Which sheets, and which wish? For example: handcrank check clock.pdf examples/clock.json');
  const report = await checkSheets(await readFile(first), await wishFrom(second));
  console.log(`Built again from ${count(report.pages, 'sheet')} and ${count(report.pieces, 'piece')}. Nothing jams.`);
  console.log(`${count(report.touching, 'pair')} pushed each other, ${report.apart} stayed clear.`);
  for (const s of report.seen) {
    const speed = Math.abs(s.speed);
    console.log(`  ${s.name}${s.at ? `, ${s.at}` : ''}: ${speed > 1 ? `${plain(speed)} turns for one turn` : `one turn for ${plain(1 / speed)}`} of the handle${s.busy < 1 ? `, moving ${Math.round(s.busy * 100)}% of the time` : ''}`);
  }
}

async function why() {
  const machine = design(await wishFrom(first));
  for (const [i, move] of machine.wish.moves.entries()) {
    const places = move.kind === 'lever' && machine.lever ? machine.lever.places.map((p) => `, ${p.name}`) : [''];
    console.log(`\n${tellWish(move)}`);
    places.forEach((name, place) => {
      if (name) console.log(`${move.name}${name}:`);
      for (const line of tellWhy(machine, i, place)) console.log(`  ${line}`);
    });
  }
}

function serve() {
  if (!/^\d{1,5}$/.test(values.port)) throw new Error('--port must be a whole number.');
  const port = Number(values.port);
  const server = makeServer();
  server.on('error', (error) => fail('code' in error && error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Try --port ${port + 1}` : error.message));
  server.listen(port, '127.0.0.1', () => console.log(`Handcrank is on http://127.0.0.1:${port}`));
}

/** @param {string} message @returns {never} */
function fail(message) {
  console.error(message);
  process.exit(1);
}
