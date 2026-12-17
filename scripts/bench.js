/** Measures what the starting version can do. The numbers in the README come from here. */

import { readdir, readFile } from 'node:fs/promises';
import { body, Push } from '../src/check/contact.js';
import { checkSheets } from '../src/check/check.js';
import { design } from '../src/plan/design.js';
import { writePdf } from '../src/print/pdf.js';
import { drawPages } from '../src/print/sheets.js';
import { apart, gearOutline } from '../src/shape/gear.js';
import { mostTeeth, readWish, USUAL, WishError } from '../src/wish/wish.js';
import { random, randomWish } from '../test/support/random.js';

console.log('Example              gears  sticks  layers    board cm   cm2  sheets  design s  check s');
let area = 0;
for (const file of (await readdir('examples')).sort()) {
  const wish = readWish(JSON.parse(await readFile(`examples/${file}`, 'utf8')));
  const start = performance.now();
  const machine = design(wish);
  const designed = performance.now();
  const pages = drawPages(machine);
  const pdf = await writePdf(pages, wish);
  const drawn = performance.now();
  await checkSheets(pdf, wish);
  const { width, height } = machine.board;
  area += (width * height) / 100;
  console.log(
    file.replace('.json', '').padEnd(20),
    String(machine.wheels.filter((w) => w.kind === 'gear').length).padStart(5), String(machine.axles.length).padStart(7), String(machine.layers).padStart(7),
    `${Math.round(width / 10)} x ${Math.round(height / 10)}`.padStart(11), Math.round((width * height) / 100).toString().padStart(5), String(pages.length).padStart(7),
    ((designed - start) / 1000).toFixed(1).padStart(9), ((performance.now() - drawn) / 1000).toFixed(1).padStart(8),
  );
}
console.log(`All boards together: ${Math.round(area)} cm2`);

const { next, pick } = random(2026);
const r = { next, pick };
let works = 0;
let refused = 0;
const asked = 200;
let slowest = 0;
for (let i = 0; i < asked; i++) {
  const wish = readWish(randomWish(r));
  const start = performance.now();
  try {
    const machine = design(wish);
    await checkSheets(await writePdf(drawPages(machine), wish), wish);
    works++;
  } catch (error) {
    if (!(error instanceof WishError)) throw error;
    refused++;
  }
  slowest = Math.max(slowest, performance.now() - start);
}
console.log(`\nRandom wishes: ${asked}. Machines that work: ${works}. Refused with a reason: ${refused}. Slowest: ${(slowest / 1000).toFixed(1)} s`);

const most = mostTeeth(USUAL);
let pairs = 0;
for (let a = 12; a <= most; a++) {
  for (let b = a; b <= most; b++) {
    const push = new Push(body(0, 0, [gearOutline(a, USUAL.tooth, USUAL.slack)]), body(apart(a, b, USUAL.tooth), 0, [gearOutline(b, USUAL.tooth, USUAL.slack)]));
    for (let i = 1; i <= 72; i++) if (!push.to(((i / 24) * 2 * Math.PI) / a)) throw new Error(`${a} and ${b} teeth jam.`);
    pairs++;
  }
}
console.log(`Pairs of gears from 12 to ${most} teeth that roll without jamming: ${pairs} of ${pairs}`);
