/**
 * The lever that changes speed.
 *
 * A gear on the handle always turns a second one, which sits on the end of an
 * arm. Swinging the arm takes that second gear to one of several others. Each
 * of those leads to the same last axle, but through different teeth, so each
 * place of the lever gives another speed.
 *
 * The axles have to stand where every one of those gears can be reached, while
 * nothing else is ever in the way. That is what is searched for here.
 */

import { apart, reach } from '../shape/gear.js';
import { fraction, over, times, value } from '../gears/fraction.js';
import { GAP, GRIP, ringReach } from './machine.js';

/**
 * @typedef {import('../gears/fraction.js').Fraction} Fraction
 * @typedef {{ x: number, y: number }} Spot
 *
 * @typedef {object} LeverPlace
 * @property {number} reached  teeth of the gear the lever can reach
 * @property {number} pushes   teeth of the gear on the same axle, which pushes the last axle
 * @property {number} last     teeth of the gear it pushes there
 * @property {Spot} at
 * @property {number} angle    of the lever
 * @property {Fraction} speed  of the last axle
 * @property {number} which    of the speeds that were asked for
 *
 * @typedef {object} LeverPlan  the handle is at 0,0
 * @property {number} first     teeth on the handle
 * @property {number} carried   teeth of the gear on the arm
 * @property {LeverPlace[]} places  in the order the lever passes them
 * @property {number[]} rests
 * @property {Spot} out
 * @property {number} off       how wrong the worst speed is
 * @property {number} cost
 */

/** Sizes tried for the gear on the handle and for the one on the arm. Three speeds take far longer, so fewer are tried. */
const FIRST = { two: [12, 14, 15, 16, 18, 20, 21, 24, 27, 30], more: [12, 16, 20, 24, 30] };
const CARRIED = [12, 15];
/** How many arrangements are followed to the end before giving up. */
const PATIENCE = { each: 1500, all: 4_000_000 };

/**
 * One way to reach one speed: which gears, and where their axle stands.
 * @typedef {{ three: Three, which: number, at: Spot, angle: number, tip: Spot, room: Room }} Way  `tip` is the end of the arm
 * @typedef {{ reached: number, pushes: number, last: number, toOut: number, tipToOut: number }} Room  how far its gears reach, and how far it and the arm are from the last axle
 */

/**
 * @param {Fraction[]} speeds
 * @param {{ most: number, within: number, tooth: number, axle: number }} limits
 * @param {number} [keep]
 * @returns {LeverPlan[]}
 */
export function findLevers(speeds, limits, keep = 24) {
  // A lever with a short swing leaves room around the handle for other things.
  const short = search(speeds, limits, keep, 2.4);
  return short.length > 0 ? short : search(speeds, limits, keep, 2 * Math.PI);
}

/** @param {Fraction[]} speeds @param {{ most: number, within: number, tooth: number, axle: number }} limits @param {number} keep @param {number} widest  the longest swing, as an angle @returns {LeverPlan[]} */
function search(speeds, { most, within, tooth, axle }, keep, widest) {
  const ring = ringReach(axle) + GAP;
  const R = (/** @type {number} */ teeth) => reach(teeth, tooth);
  const D = (/** @type {number} */ a, /** @type {number} */ b) => apart(a, b, tooth);
  const far = (/** @type {Spot} */ a, /** @type {Spot} */ b) => Math.hypot(a.x - b.x, a.y - b.y);
  const home = { x: 0, y: 0 };
  const options = new Map((speeds.length > 2 ? FIRST.more : FIRST.two).filter((f) => f <= most).map((first) => [first, speeds.map((s) => threes(over(s, fraction(BigInt(first), 1n)), most, within))]));

  /** @type {LeverPlan[]} */
  const found = [];
  let looked = 0;
  // Axles close together first. Once something fits, a little further is tried too, in case it is neater.
  for (let q = 60, enough = Infinity; q <= Math.min(enough, 300) && looked < PATIENCE.all; q += speeds.length > 2 ? 9 : 6) {
    const out = { x: q, y: 0 };
    for (const [first, lists] of options) {
      for (const carried of CARRIED) {
        const arm = D(first, carried);
        const ways = lists.map((list, which) => list.flatMap((three) => placesFor(three, which, first, carried, out)));
        if (ways.some((w) => w.length === 0)) continue;
        // Every arrangement has a mirror image, so the first axle only needs to be tried on one side.
        ways[0] = /** @type {Way[]} */ (ways[0]).filter((w) => w.angle >= 0);
        let here = 0;
        let tried = 0;
        for (const set of together(ways, (a, b) => fits(a, b, R(carried)))) {
          if (here > 3 || tried++ > PATIENCE.each) break;
          looked++;
          const plan = swingThrough(set, first, carried, arm, out);
          if (!plan) continue;
          here++;
          found.push(plan);
        }
      }
    }
    if (enough === Infinity && found.length > 0) enough = q + 30;
  }
  return found.sort((a, b) => a.cost - b.cost).slice(0, keep);

  /** @param {Three} three @param {number} which @param {number} first @param {number} carried @param {Spot} out @returns {Way[]} */
  function placesFor(three, which, first, carried, out) {
    const arm = D(first, carried);
    const { reached, pushes, last } = three;
    const long = D(first, reached) + tooth * carried;
    const short = D(pushes, last);
    if (short < R(reached) + ring || long < R(pushes) + ring || out.x < R(last) + ring) return [];
    const cos = (out.x ** 2 + long ** 2 - short ** 2) / (2 * out.x * long);
    if (Math.abs(cos) > 1) return [];
    const open = Math.acos(cos);
    const room = { reached: R(reached), pushes: R(pushes), last: R(last), toOut: short, tipToOut: 0 };
    const turned = (/** @type {number} */ r, /** @type {number} */ angle) => ({ x: r * Math.cos(angle), y: r * Math.sin(angle) });
    // With the arm there, its tip and its grip must miss the last axle.
    room.tipToOut = far(turned(arm, open), out);
    if (room.tipToOut < room.last + ring || !gripMisses(open, arm, out)) return [];
    return [open, -open].map((angle) => ({ three, which, angle, at: turned(long, angle), tip: turned(arm, angle), room }));
  }

  /** The hand of the last axle needs some room at the front, where the lever swings. @param {number} angle @param {number} arm @param {Spot} out */
  function gripMisses(angle, arm, out) {
    const along = Math.max(0, Math.min(arm + GRIP, out.x * Math.cos(angle)));
    return far({ x: along * Math.cos(angle), y: along * Math.sin(angle) }, out) >= 36;
  }

  /** Can these two stand in the same machine? @param {Way} a @param {Way} b @param {number} carried  how far the gear on the arm reaches */
  function fits(a, b, carried) {
    const p = a.room;
    const r = b.room;
    const gap = (a.at.x - b.at.x) ** 2 + (a.at.y - b.at.y) ** 2;
    if (gap < (p.reached + r.reached + GAP) ** 2 || gap < (Math.max(p.pushes, r.pushes) + ring) ** 2) return false;
    // Gears that push the same gear are in the same layer.
    if (a.three.last === b.three.last && gap < (p.pushes + r.pushes + GAP) ** 2) return false;
    // The gears on the last axle turn above and below the other axles, never through them.
    if (Math.min(p.toOut, p.tipToOut) < r.last + ring || Math.min(r.toOut, r.tipToOut) < p.last + ring) return false;
    // While the lever is at one, it must stay clear of the other.
    return clear(a.tip, b) && clear(b.tip, a);

    function clear(/** @type {Spot} */ tip, /** @type {Way} */ way) {
      const { reached, pushes } = way.room;
      return (tip.x - way.at.x) ** 2 + (tip.y - way.at.y) ** 2 >= Math.max(carried + reached + 0.5, pushes + ring) ** 2;
    }
  }

  /** @param {Way[]} set @param {number} first @param {number} carried @param {number} arm @param {Spot} out @returns {LeverPlan | undefined} */
  function swingThrough(set, first, carried, arm, out) {
    const covers = Math.max(...set.map((w) => R(w.three.last)));
    const sorted = set.toSorted((a, b) => a.angle - b.angle);
    // The lever swings from the first place to the last, and never all the way round. Which one is first is a choice.
    for (let start = 0; start < set.length; start++) {
      const row = sorted.map((_, i) => {
        const way = /** @type {Way} */ (sorted[(start + i) % set.length]);
        return { ...way, angle: way.angle + (start + i >= set.length ? 2 * Math.PI : 0) };
      });
      const swung = /** @type {Way} */ (row.at(-1)).angle - /** @type {Way} */ (row[0]).angle;
      if (swung > widest) continue;
      const rests = swing(row.map((w) => w.angle), (angle, from) => {
        const tip = { x: arm * Math.cos(angle), y: arm * Math.sin(angle) };
        if (far(tip, out) < covers + ring) return undefined;
        if (!gripMisses(angle, arm, out)) return undefined;
        let touching = 0;
        for (const [k, way] of row.entries()) {
          const gap = far(tip, way.at);
          if (gap < R(way.three.pushes) + ring) return undefined;
          if (gap < R(carried) + R(way.three.reached) + 0.5) {
            touching++;
            // Only the gears next to where it is now may be touched.
            if (k !== from && k !== from + 1) return undefined;
          }
        }
        return touching;
      });
      if (!rests) continue;
      const places = row.map(({ three: { reached, pushes, last }, at, angle, which }) => {
        const speed = times(fraction(BigInt(first), BigInt(reached)), fraction(BigInt(pushes), BigInt(last)));
        return { reached, pushes, last, at, angle, speed, which };
      });
      const all = [home, out, ...row.map((w) => w.at)];
      const spread = (/** @type {number[]} */ n) => Math.max(...n) - Math.min(...n);
      const teeth = first + row.reduce((sum, w) => sum + w.three.teeth, 0);
      const layers = new Set(row.map((w) => w.three.last)).size;
      const off = Math.max(...row.map((w) => w.three.off));
      const cost = teeth + 25 * layers + (spread(all.map((s) => s.x)) + spread(all.map((s) => s.y))) / 3 + 20 * swung + (off > 0 ? 1e4 : 0);
      return { first, carried, places, rests, out, off, cost };
    }
    return undefined;
  }
}

/**
 * One way for each speed, all of which fit together.
 * @param {Way[][]} ways @param {(a: Way, b: Way) => boolean} fits @returns {Generator<Way[]>}
 */
function* together(ways, fits) {
  const [head = [], ...rest] = ways;
  for (const one of head) {
    if (rest.length === 0) yield [one];
    else for (const others of together(rest.map((list) => list.filter((w) => fits(one, w))), fits)) yield [one, ...others];
  }
}

/**
 * Walks the lever from place to place, and finds a rest between each two.
 * @param {number[]} at
 * @param {(angle: number, from: number) => number | undefined} look  how many gears are touched there, or undefined if something is in the way
 */
function swing(at, look) {
  const rests = [];
  for (let i = 0; i + 1 < at.length; i++) {
    const a = /** @type {number} */ (at[i]);
    const b = /** @type {number} */ (at[i + 1]);
    // A quick look first: most arrangements fail on it.
    for (let s = 1; s < 12; s++) if (look(a + ((b - a) * s) / 12, i) === undefined) return undefined;
    const steps = Math.max(8, Math.ceil((b - a) / 0.02));
    const free = [];
    for (let s = 0; s <= steps; s++) {
      const angle = a + ((b - a) * s) / steps;
      const touched = look(angle, i);
      if (touched === undefined) return undefined;
      if (touched === 0) free.push(angle);
    }
    // A rest that is easy to find by hand, not a hair's breadth. It also keeps the two speeds apart.
    if (free.length < 3) return undefined;
    rests.push(/** @type {number} */ (free[free.length >> 1]));
  }
  return rests;
}

/** @typedef {{ reached: number, pushes: number, last: number, off: number, teeth: number }} Three */

/**
 * Three gears with pushes / (reached x last) equal to a goal, small ones first.
 * @param {Fraction} goal @param {number} most @param {number} within
 */
function threes(goal, most, within) {
  const wanted = value(goal);
  /** @type {Three[]} */
  const out = [];
  for (let reached = 12; reached <= most; reached++) {
    for (let last = 12; last <= most; last++) {
      const pushes = Math.round(wanted * reached * last);
      if (pushes < 12 || pushes > most) continue;
      const exact = over(fraction(BigInt(pushes), BigInt(reached * last)), goal);
      const off = exact.up === exact.down ? 0 : Math.abs(value(exact) - 1);
      if (off <= within) out.push({ reached, pushes, last, off, teeth: reached + pushes + last });
    }
  }
  return out.sort((a, b) => Number(a.off > 0) - Number(b.off > 0) || a.teeth - b.teeth).slice(0, 160);
}
