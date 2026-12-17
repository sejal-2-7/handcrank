import assert from 'node:assert/strict';
import { test } from 'node:test';
import { body, clash, Push } from '../src/check/contact.js';
import { exactly, fraction, over, same, value } from '../src/gears/fraction.js';
import { findTrains } from '../src/gears/train.js';
import { findLevers } from '../src/plan/lever.js';
import { apart, gearOutline } from '../src/shape/gear.js';
import { circle, holderOutline, starAngle, starOutline, stopGo, STOPS } from '../src/shape/stopgo.js';
import { readWish, WishError } from '../src/wish/wish.js';
import { random } from './support/random.js';

const TURN = 2 * Math.PI;
const gear = (/** @type {number} */ teeth, x = 0, slack = 0.5) => body(x, 0, [gearOutline(teeth, 3.5, slack)]);

test('a number becomes exactly that fraction', () => {
  assert.deepEqual(exactly(0.5), { up: 1n, down: 2n });
  assert.deepEqual(exactly(29.530589), { up: 29530589n, down: 1000000n });
  assert.ok(same(over(exactly(1.5), exactly(0.1)), fraction(15n, 1n)));
  assert.throws(() => fraction(1n, 0n));
});

test('the search for teeth finds nothing worse than trying every pair of pairs', () => {
  const most = 22;
  const r = random(5);
  for (let i = 0; i < 12; i++) {
    const goal = fraction(BigInt(1 + Math.floor(r.next() * 40)), BigInt(1 + Math.floor(r.next() * 40)));
    if (value(goal) < 0.31 || value(goal) > 3.2) continue;
    let best = Infinity;
    for (let a = 12; a <= most; a++) for (let b = 12; b <= most; b++) {
      best = Math.min(best, Math.abs(a / b / value(goal) - 1));
      for (let c = a; c <= most; c++) for (let d = 12; d <= most; d++) best = Math.min(best, Math.abs((a * c) / (b * d) / value(goal) - 1));
    }
    const found = findTrains(goal, 'any', { most, within: 0 })[0];
    assert.ok(found && found.off <= best + 1e-12, `${goal.up}/${goal.down}: ${found?.off} is worse than ${best}`);
  }
});

test('a train has the speed and the direction that were asked for', () => {
  const r = random(9);
  for (let i = 0; i < 60; i++) {
    const goal = over(exactly(1), exactly(r.pick([1, 2, 5, 12, 24, 29.5, 60, 0.5, 0.25])));
    const way = r.pick(/** @type {const} */ (['same', 'opposite']));
    for (const train of findTrains(goal, way, { most: 53, within: 0.001 })) {
      const speed = train.pairs.reduce((s, p) => (s * p.driver) / p.driven, 1);
      assert.ok(Math.abs(speed / value(goal) - 1) <= 0.001);
      assert.equal(train.off === 0, same(train.speed, goal));
      const flips = train.pairs.reduce((n, p) => n + (p.idler ? 2 : 1), 0);
      assert.equal(flips % 2 === 0, way === 'same');
      assert.ok(train.pairs.every((p) => Math.min(p.driver, p.driven) >= 12 && Math.max(p.driver, p.driven) <= 53));
    }
  }
});

test('gears of any two sizes push each other round, at the speed of their teeth', () => {
  for (const [a, b] of /** @type {const} */ ([[12, 12], [12, 53], [53, 12], [17, 31], [40, 53]])) {
    const push = new Push(gear(a), gear(b, apart(a, b, 3.5)));
    const go = (/** @type {number} */ teeth) => {
      const from = push.turned;
      for (let i = 1; i <= teeth * 30; i++) assert.ok(push.to(from + ((i / 30) * TURN) / a), `${a} and ${b} jam`);
    };
    go(3);
    const before = push.followed ?? 0;
    go(a);
    assert.ok(Math.abs((push.followed ?? 0) - before + (TURN * a) / b) < 1e-5);
  }
});

test('gears that are too close jam, and gears that are too far apart slip', () => {
  const tight = new Push(gear(12), gear(20, apart(12, 20, 3.5) - 1.5));
  let jammed = tight.followed === undefined;
  for (let i = 1; i <= 100 && !jammed; i++) jammed = !tight.to((i / 100) * TURN * 0.3);
  assert.ok(jammed);
  const wide = new Push(gear(12), gear(20, apart(12, 20, 3.5) + 5));
  for (let i = 1; i <= 400; i++) wide.to((i / 400) * TURN);
  const there = wide.followed ?? 0;
  for (let i = 1; i <= 400; i++) wide.to(TURN + (i / 400) * TURN);
  assert.ok(wide.play() > 0.1 || Math.abs((wide.followed ?? 0) - there + (TURN * 12) / 20) > 1e-3);
});

test('touching is found wherever it happens', () => {
  const square = (/** @type {number} */ x) => body(x, 0, [[[-5, -5], [5, -5], [5, 5], [-5, 5]]]);
  assert.equal(clash(square(0), 0, square(10.1), 0), false);
  assert.equal(clash(square(0), 0, square(9.9), 0.001), true);
  assert.equal(clash(square(0), Math.PI / 4, square(11), 0), true);
  assert.equal(clash(square(0), Math.PI / 4, square(12.2), 0), false);
});

test('a stop-and-go pair moves one step for each turn, and holds still in between', () => {
  for (const stick of [2, 6, 10]) {
    for (let steps = STOPS.fewest; steps <= STOPS.most; steps++) {
      const g = stopGo(steps, stick);
      const holder = holderOutline(g);
      assert.ok(Math.min(...holder.map((p) => Math.hypot(...p))) > stick / 2 + 1.8, 'there is cardboard left around the stick');
      assert.ok(2 * g.star < 194, 'it fits on a sheet');
      const push = new Push(body(0, 0, [holder, circle(g.pin / 2, g.arm)]), body(g.apart, 0, [starOutline(g)]), Math.PI);
      const start = push.followed ?? NaN;
      let loosest = 0;
      for (let i = 1; i <= 360; i++) {
        assert.ok(push.to(Math.PI + (i / 360) * TURN), `${steps} stops jam`);
        if (i % 12 === 0) loosest = Math.max(loosest, push.play());
      }
      assert.ok(Math.abs((push.followed ?? 0) - start + TURN / steps) < loosest + 1e-6);
      assert.ok(loosest < 0.08, `${steps} stops can be wiggled by ${loosest}`);
      assert.ok(Math.abs(starAngle(g, Math.PI + TURN) - starAngle(g, Math.PI) + TURN / steps) < 1e-9);
    }
  }
});

test('a lever reaches each speed on its own, with a rest in between', () => {
  const f = (/** @type {number} */ a, /** @type {number} */ b) => fraction(BigInt(a), BigInt(b));
  for (const speeds of [[f(1, 2), f(2, 1)], [f(1, 3), f(1, 2), f(1, 1)]]) {
    const plans = findLevers(speeds, { most: 53, within: 0.001, tooth: 3.5, axle: 6 });
    assert.ok(plans.length > 0);
    for (const plan of plans) {
      assert.equal(plan.rests.length, speeds.length - 1);
      const angles = plan.places.map((p) => p.angle);
      assert.deepEqual(angles, angles.toSorted((a, b) => a - b));
      for (const p of plan.places) assert.ok(Math.abs(value(p.speed) / value(speeds[p.which] ?? f(0, 1)) - 1) <= 0.001);
      assert.equal(plan.places.every((p) => same(p.speed, speeds[p.which] ?? f(0, 1))), plan.off === 0);
    }
    assert.equal(plans[0]?.off, 0, 'the first one is exact');
  }
});

test('nothing is ever in the way of a lever, in any arrangement that is offered', () => {
  const f = (/** @type {number} */ a, /** @type {number} */ b) => fraction(BigInt(a), BigInt(b));
  const tooth = 3.5;
  const edge = (/** @type {number} */ teeth) => (tooth * teeth) / 2 + tooth;
  for (const speeds of [[f(1, 2), f(2, 1)], [f(1, 4), f(1, 1)], [f(1, 1), f(3, 1)], [f(1, 10), f(1, 5)], [f(2, 3), f(3, 4)], [f(3, 1), f(7, 2)], [f(1, 3), f(1, 2), f(1, 1)]]) {
    for (const plan of findLevers(speeds, { most: 53, within: 0.001, tooth, axle: 6 })) {
      const arm = (tooth * (plan.first + plan.carried)) / 2;
      const from = plan.places[0]?.angle ?? 0;
      const to = plan.places.at(-1)?.angle ?? 0;
      let lettingGo = 0;
      let free = false;
      for (let i = 0; i <= 1500; i++) {
        const angle = from + ((to - from) * i) / 1500;
        const far = (/** @type {{ x: number, y: number }} */ p) => Math.hypot(p.x - arm * Math.cos(angle), p.y - arm * Math.sin(angle));
        for (const p of plan.places) {
          assert.ok(far(plan.out) > edge(p.last) + 3, 'the swinging stick misses the gears of the last one');
          assert.ok(far(p.at) > edge(p.pushes) + 3, 'and those that push them');
        }
        for (const [k, p] of plan.places.entries()) {
          for (const other of plan.places.slice(k + 1)) {
            const gap = Math.hypot(p.at.x - other.at.x, p.at.y - other.at.y);
            assert.ok(gap > edge(p.reached) + edge(other.reached));
            assert.ok(p.last !== other.last || gap > edge(p.pushes) + edge(other.pushes), 'gears in one layer stay apart');
          }
        }
        const touching = plan.places.filter((p) => far(p.at) < edge(p.reached) + edge(plan.carried)).length;
        assert.ok(touching <= 1, 'never two speeds at once');
        if (touching === 0 && !free) lettingGo++;
        free = touching === 0;
      }
      assert.equal(lettingGo, speeds.length - 1);
    }
  }
});

test('a wish that makes no sense is refused in plain words', () => {
  const turn = { kind: 'turn', name: 'A', handle: 1, turns: 1 };
  /** @type {[unknown, RegExp][]} */
  const bad = [
    [null, /not written/],
    [{ moves: [] }, /Nothing is asked to move/],
    [{ moves: [turn, { ...turn, name: 'a' }] }, /both called "a"/],
    [{ moves: [{ ...turn, handle: 0 }] }, /should be a number from/],
    [{ moves: [{ ...turn, handle: '1' }] }, /should be a number from/],
    [{ moves: [{ ...turn, name: 'Café' }] }, /cannot be printed/],
    [{ moves: [{ ...turn, way: 'up' }] }, /should be one of/],
    [{ moves: [{ kind: 'step', name: 'S', handle: 1, stops: 4.5 }] }, /whole number/],
    [{ moves: [{ kind: 'lever', name: 'L', speeds: [turn] }] }, /2 or 3 speeds/],
    [{ moves: [{ kind: 'lever', name: 'L', speeds: [{ name: 'x', handle: 1, turns: 2 }, { name: 'y', handle: 2, turns: 4 }] }] }, /are the same/],
    [{ moves: Array.from({ length: 7 }, (_, i) => ({ ...turn, name: `T${i}` })) }, /6 things at most/],
    [{ moves: [turn], build: { tooth: 50 } }, /tooth size/],
  ];
  for (const [wish, why] of bad) assert.throws(() => readWish(wish), (e) => e instanceof WishError && why.test(e.message), String(why));
});
