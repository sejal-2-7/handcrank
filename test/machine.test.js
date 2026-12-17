import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { checkSheets } from '../src/check/check.js';
import { body, clash } from '../src/check/contact.js';
import { Motion } from '../src/motion/motion.js';
import { readSheets } from '../src/check/read.js';
import { design } from '../src/plan/design.js';
import { printMachine } from '../src/print/sheets.js';
import { gearOutline } from '../src/shape/gear.js';
import { circle, holderOutline, starOutline } from '../src/shape/stopgo.js';
import { speedOf, tellWhy, tellWish } from '../src/view/tell.js';
import { readWish, WishError } from '../src/wish/wish.js';
import { random, randomWish } from './support/random.js';

/** @typedef {import('../src/plan/machine.js').Machine} Machine */

const TURN = 2 * Math.PI;
const folder = new URL('../examples/', import.meta.url);
/** @param {string} name */
const example = async (name) => readWish(JSON.parse(await readFile(new URL(`${name}.json`, folder), 'utf8')));
/** @template T @param {T | undefined} value @returns {T} */
const sure = (value) => {
  assert.ok(value !== undefined);
  return value;
};

test('every example works when it is built again from its printed sheets', async () => {
  for (const file of await readdir(folder)) {
    const wish = await example(file.replace('.json', ''));
    const report = await checkSheets(await printMachine(design(wish)), wish);
    const expected = wish.moves.reduce((n, m) => n + (m.kind === 'lever' ? m.speeds.length : 1), 0);
    assert.equal(report.seen.length, expected, file);
  }
});

test('machines nobody has thought about either work, or are refused with a reason', async () => {
  const r = random(31);
  let works = 0;
  for (let i = 0; i < 24; i++) {
    const given = randomWish(r);
    const wish = readWish(given);
    let machine;
    try {
      machine = design(wish);
    } catch (error) {
      assert.ok(error instanceof WishError, JSON.stringify(given));
      continue;
    }
    await checkSheets(await printMachine(machine), wish).catch((error) => assert.fail(`${error.message} ${JSON.stringify(given)}`));
    works++;
  }
  assert.ok(works >= 20, `only ${works} of 24 could be made`);
});

test('the same wish always gives the same machine', async () => {
  const wish = await example('shop-window');
  assert.deepEqual(design(wish), design(wish));
});

test('the checker finds every way of spoiling a machine', async () => {
  const wish = await example('shop-window');
  const good = design(wish);
  await checkSheets(await printMachine(good), wish);
  const gear = (/** @type {Machine} */ m, /** @type {(w: Machine['wheels'][number], i: number) => boolean} */ which) => sure(m.wheels.find((w, i) => w.kind === 'gear' && which(w, i)));
  /** @type {Record<string, [(m: Machine) => void, RegExp]>} */
  const spoilt = {
    'a stick 2 mm too close': [(m) => void (sure(m.axles[m.outs[1] ?? 0]).x += 2), /jam|fit|cannot get past|loose|move/],
    'a gear with one tooth more': [(m) => void (gear(m, (w) => w.axle === m.outs[1]).teeth += 1), /jam|fit|turns/],
    'a gear in another layer': [(m) => void (gear(m, (w) => w.axle === m.outs[1]).layer += 1), /does not move|way|jam|both called|fit|past|touch/],
    'two hands swapped': [(m) => void ([m.outs[0], m.outs[1]] = [m.outs[1] ?? 0, m.outs[0] ?? 0]), /turns|wait|moving/],
    'two speeds of the lever swapped': [(m) => {
      const [a, b] = sure(m.lever).places;
      [sure(a).name, sure(b).name] = [sure(b).name, sure(a).name];
    }, /at "(slow|fast)" turns/],
    'a lever that is too long': [(m) => void (sure(m.lever).arm += 3), /fit|jam|slot|reach|loose/],
    'a lever that is far too long': [(m) => void (sure(m.lever).arm += 4), /is loose/],
    'a star with another number of stops': [(m) => {
      const go = sure(sure(m.wheels.find((w) => w.kind === 'star')).go);
      go.steps = 7;
      go.star = go.apart * Math.cos(Math.PI / 7);
    }, /jam|fit|turns|loose/],
    'a board that is too small': [(m) => void (m.board.width -= 120), /not on the board/],
    'a board that was shrunk a little by the printer': [(m) => void m.axles.forEach((a) => ((a.x *= 0.97), (a.y *= 0.97))), /jam|fit|past|reach|slot/],
  };
  for (const [what, [spoil, why]] of Object.entries(spoilt)) {
    const machine = structuredClone(good);
    spoil(machine);
    await assert.rejects(printMachine(machine).then((pdf) => checkSheets(pdf, wish)), (e) => e instanceof Error && why.test(e.message) && !(e instanceof TypeError), what);
  }
});

test('the checker refuses a lever that never lets go between two speeds', async () => {
  // Made by hand. The two gears stand as close together as they can without touching.
  const wish = readWish({ moves: [{ kind: 'lever', name: 'Fan', speeds: [{ name: 'slow', handle: 4, turns: 1 }, { name: 'fast', handle: 2, turns: 1 }] }] });
  /** @param {number} angle @returns {Machine} */
  const build = (angle) => {
    const [x, y] = [120, 170];
    const at = (/** @type {number} */ name, /** @type {number} */ r, /** @type {number} */ a) => ({ name: 'HABCD'.charAt(name), x: x + r * Math.cos(a), y: y + r * Math.sin(a) });
    const wheel = (/** @type {number} */ axle, /** @type {number} */ layer, /** @type {number} */ teeth) => ({ axle, layer, teeth, kind: /** @type {const} */ ('gear') });
    const last = 105 * Math.cos(angle) * 2;
    return {
      wish,
      axles: [at(0, 0, 0), at(1, 42, -angle), at(2, last, 0), at(3, 105, -angle), at(4, 105, angle)],
      wheels: [wheel(0, 0, 12), wheel(1, 0, 12), wheel(3, 0, 24), wheel(3, 1, 20), wheel(4, 0, 24), wheel(4, 2, 30), wheel(2, 1, 40), wheel(2, 2, 30)],
      joins: [{ driver: 0, driven: 1 }, { driver: 3, driven: 6 }, { driver: 5, driven: 7 }],
      outs: [2],
      lever: { pivot: 0, swing: 1, arm: 42, places: [{ name: 'slow', angle: -angle, wheel: 2 }, { name: 'fast', angle, wheel: 4 }], rests: [0], move: 0 },
      layers: 3,
      board: { width: 440, height: 340 },
    };
  };
  const degree = Math.PI / 180;
  assert.equal((await checkSheets(await printMachine(build(29 * degree)), wish)).seen.length, 2);
  await assert.rejects(printMachine(build(26.1 * degree)).then((pdf) => checkSheets(pdf, wish)), /two speeds at the same time/);
});

test('the checker compares with what was asked, not with what was made', async () => {
  const wish = await example('clock');
  const pdf = await printMachine(design(wish));
  const other = structuredClone(wish);
  sure(other.moves[1]).way = 'opposite';
  await assert.rejects(checkSheets(pdf, other), /"Hours" turns the wrong way/);
  const move = sure(wish.moves[1]);
  if (move.kind === 'turn') move.handle = 11;
  await assert.rejects(checkSheets(pdf, wish), /"Hours" turns 0\.08333 times/);
});

test('wheels that are drawn moving never cut into each other', async () => {
  for (const name of ['shop-window', 'three-speeds', 'moons']) {
    const machine = design(await example(name));
    const motion = new Motion(machine);
    const { tooth, slack } = machine.wish.build;
    const shapes = machine.wheels.map((w) => (w.kind === 'gear' ? [gearOutline(w.teeth, tooth, slack)] : w.go && w.kind === 'star' ? [starOutline(w.go)] : w.go ? [holderOutline(w.go), circle(w.go.pin / 2, w.go.arm)] : []));
    for (let place = 0; place < (machine.lever?.places.length ?? 1); place++) {
      if (machine.lever) motion.shift(place);
      for (let i = 0; i < 160; i++) {
        motion.turn(motion.handle + TURN / 53);
        for (const [a, wa] of machine.wheels.entries()) {
          for (const [b, wb] of machine.wheels.entries()) {
            if (b <= a || wa.layer !== wb.layer) continue;
            const pa = motion.spot(wa.axle);
            const pb = motion.spot(wb.axle);
            assert.equal(clash(body(pa.x, pa.y, sure(shapes[a])), motion.angle(a), body(pb.x, pb.y, sure(shapes[b])), motion.angle(b)), false, `${name}: wheels ${a} and ${b}, step ${i}, place ${place}`);
          }
        }
      }
    }
  }
});

test('moving the lever does not throw the last stick forward', async () => {
  const machine = design(await example('three-speeds'));
  const motion = new Motion(machine);
  motion.turn(1);
  const before = sure(motion.turned[2]);
  motion.shift(-1, 0);
  assert.equal(motion.turned[2], before);
  motion.turn(4);
  assert.equal(motion.turned[2], before, 'nothing moves in a rest');
  motion.shift(1);
  assert.ok(Math.abs(sure(motion.turned[2]) - before) < TURN / 12, 'the teeth meet within one tooth');
});

test('the explanation adds up', async () => {
  const machine = design(await example('clock'));
  assert.ok(Math.abs(speedOf(machine, sure(machine.outs[1])) - 1 / 12) < 1e-12);
  assert.match(tellWhy(machine, 1).join(' '), /Together: 12 turns of the handle for one turn of stick [A-Z]\./);
  assert.match(tellWhy(machine, 1).at(-1) ?? '', /the same way as the handle/);
  assert.equal(tellWish(sure(machine.wish.moves[1])), 'Hours: 12 turns of the handle give 1 turn, the same way round.');
});

test('a long explanation goes on over the page, and is never cut off', async () => {
  const dials = [3, 12, 24].map((handle) => ({ kind: 'turn', name: `Dial ${handle}`, handle, turns: 1, way: 'same' }));
  const lever = { kind: 'lever', name: 'Fan', way: 'same', speeds: [{ name: 'slow', handle: 2, turns: 1 }, { name: 'fast', handle: 1, turns: 1 }] };
  const wish = readWish({ moves: [...dials, lever, { kind: 'step', name: 'Picture', handle: 3, stops: 6 }], build: { paper: 'Letter' } });
  const { pieces } = await readSheets(await printMachine(design(wish)));
  assert.equal(pieces.filter((p) => p.kind === 'Why').length, 6);
  assert.ok(new Set(pieces.flatMap((p) => (p.kind === 'Why' ? [p.page] : []))).size > 1, 'it needs a second page');
  for (const p of pieces) if (p.kind === 'Why') assert.match(p.texts.join(' '), /as the handle\.$|from the handle\.$/);
});

test('speeds no gears can reach are refused, with the closest that can be made', () => {
  const ask = (/** @type {object} */ move) => () => design(readWish({ moves: [move] }));
  assert.throws(ask({ kind: 'turn', name: 'Years', handle: 100000, turns: 1 }), /Years is out of reach.*one turn for \d/);
  assert.throws(ask({ kind: 'lever', name: 'Rocket', speeds: [{ name: 'a', handle: 40, turns: 1 }, { name: 'b', handle: 1, turns: 40 }] }), /too far apart: the fastest is 1,600 times the slowest/);
});
