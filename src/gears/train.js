/**
 * Finds gears for a speed. One pair of gears can only do a few speeds, so up
 * to three pairs may follow each other, and each pair multiplies the last.
 */

import { fraction, same, times, value } from './fraction.js';
import { FEWEST } from '../shape/gear.js';

/**
 * @typedef {import('./fraction.js').Fraction} Fraction
 *
 * @typedef {object} Pair
 * @property {number} driver   teeth of the gear that pushes
 * @property {number} driven   teeth of the gear that is pushed
 * @property {number} [idler]  teeth of a gear between the two, which only turns the direction round
 *
 * @typedef {object} Train
 * @property {Pair[]} pairs
 * @property {Fraction} speed  turns of the last axle for one turn of the first, always above zero
 * @property {number} off      how wrong it is, as a share: 0.01 is one in a hundred
 * @property {number} cost     more teeth and more axles cost more
 */

/** What another axle costs, counted in teeth. */
const AXLE = 34;
/** Teeth of a gear that only changes the direction. */
const IDLER = 14;

/** @typedef {{ driver: number, driven: number, speed: number, teeth: number }} Choice */

/** @type {Map<number, Choice[]>} */
const known = new Map();

/** Every speed one pair of gears can do, slowest first, each with its smallest gears. @param {number} most */
function choices(most) {
  let all = known.get(most);
  if (all) return all;
  /** @type {Map<string, Choice>} */
  const best = new Map();
  for (let driver = FEWEST; driver <= most; driver++) {
    for (let driven = FEWEST; driven <= most; driven++) {
      const { up, down } = fraction(BigInt(driver), BigInt(driven));
      const key = `${up}/${down}`;
      const teeth = driver + driven;
      if (teeth < (best.get(key)?.teeth ?? Infinity)) best.set(key, { driver, driven, speed: driver / driven, teeth });
    }
  }
  all = [...best.values()].sort((a, b) => a.speed - b.speed);
  known.set(most, all);
  return all;
}

/**
 * @param {Fraction} goal  turns of the last axle for one turn of the first, above zero
 * @param {'same' | 'opposite' | 'any'} way
 * @param {{ most: number, within: number, keep?: number }} limits  most teeth on a gear, how wrong it may be, how many to return
 * @returns {Train[]} the best first
 */
export function findTrains(goal, way, { most, within, keep = 4 }) {
  const all = choices(most);
  const target = value(goal);
  /** @type {Map<string, Train>} */
  const found = new Map();
  let worst = Infinity;

  /** Exact ones first, then close enough, then the closest. @param {Train} t */
  const rank = (t) => (t.off === 0 ? t.cost : t.off <= within ? 1e4 + t.cost : 1e6 + t.off * 1e9);

  /** @param {Choice[]} used */
  const offer = (used) => {
    const speed = used.reduce((product, c) => product * c.speed, 1);
    let off = Math.abs(speed / target - 1);
    const turned = used.length % 2 === 1;
    const idler = way !== 'any' && turned !== (way === 'opposite');
    const cost = used.reduce((sum, c) => sum + c.teeth, 0) + AXLE * used.length + (idler ? AXLE + IDLER : 0);
    if (off < 1e-9) off = 0;
    if (rank({ pairs: [], speed: goal, off, cost }) >= worst) return;
    // The largest gears go last, so that they do not cover the next axle along.
    const pairs = used.toSorted((a, b) => b.speed - a.speed).map(({ driver, driven }) => /** @type {Pair} */ ({ driver, driven }));
    const exact = pairs.reduce((product, p) => times(product, fraction(BigInt(p.driver), BigInt(p.driven))), fraction(1n, 1n));
    off = same(exact, goal) ? 0 : Math.abs(value(exact) / target - 1) || Number.EPSILON;
    if (idler) pairs[0] = { .../** @type {Pair} */ (pairs[0]), idler: IDLER };
    const train = { pairs, speed: exact, off, cost };
    found.set(pairs.map((p) => `${p.driver}/${p.driven}`).join(' '), train);
    if (found.size > keep * 8) {
      const kept = [...found].sort((a, b) => rank(a[1]) - rank(b[1])).slice(0, keep * 2);
      found.clear();
      for (const [key, t] of kept) found.set(key, t);
      worst = rank(/** @type {[string, Train]} */ (kept.at(-1))[1]);
    }
  };

  /** The two speeds on either side of a goal. @param {number} speed @param {(c: Choice) => void} use */
  const near = (speed, use) => {
    let low = 0;
    let high = all.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (/** @type {Choice} */ (all[middle]).speed < speed * (1 - 1e-12)) low = middle + 1;
      else high = middle;
    }
    const above = all[low];
    const below = all[low - 1];
    if (above) use(above);
    if (below) use(below);
  };

  const slowest = /** @type {Choice} */ (all[0]).speed;
  const fastest = 1 / slowest;
  near(target, (c) => offer([c]));
  for (const a of all) near(target / a.speed, (b) => offer([a, b]));
  const good = () => [...found.values()].filter((t) => t.off <= within).length;
  if (good() < keep || ![...found.values()].some((t) => t.off === 0)) {
    for (let i = 0; i < all.length; i++) {
      const a = /** @type {Choice} */ (all[i]);
      for (let j = i; j < all.length; j++) {
        const b = /** @type {Choice} */ (all[j]);
        const rest = target / (a.speed * b.speed);
        if (rest < slowest * 0.999 || rest > fastest * 1.001) continue;
        near(rest, (c) => offer([a, b, c]));
      }
    }
  }
  return [...found.values()].sort((a, b) => rank(a) - rank(b)).slice(0, keep);
}
