/**
 * From a wish to a machine.
 *
 * 1. For each thing that should move, look for gears that give its speed. They
 *    may start from any axle that already turns, not only from the handle.
 * 2. Several complete lists of gears are kept, the cheap ones first.
 * 3. The first few that fit on a board are compared, and the neatest wins.
 */

import { exactly, fraction, over, same, size, times, value } from '../gears/fraction.js';
import { findTrains } from '../gears/train.js';
import { stopGo } from '../shape/stopgo.js';
import { apart, reach } from '../shape/gear.js';
import { discReach } from '../shape/stopgo.js';
import { EDGE, mostTeeth, PAPER, tileSize, WishError } from '../wish/wish.js';
import { findLevers } from './lever.js';
import { GAP, GRIP, MARGIN, ringReach } from './machine.js';
import { place } from './place.js';

/**
 * @typedef {import('../gears/fraction.js').Fraction} Fraction
 * @typedef {import('../gears/train.js').Train} Train
 * @typedef {import('../wish/wish.js').Wish} Wish
 * @typedef {import('../wish/wish.js').MoveWish} MoveWish
 * @typedef {import('./machine.js').Machine} Machine
 * @typedef {import('./lever.js').LeverPlan} LeverPlan
 *
 * @typedef {object} Draft  a list of gears that is being made longer
 * @property {(Fraction | undefined)[]} speeds  of each axle for one turn of the handle; undefined if it stops or changes
 * @property {import('./place.js').Part[]} parts
 * @property {import('./machine.js').Join[]} joins
 * @property {number[]} outs
 * @property {number} cost
 * @property {LeverPlan} [lever]
 */

const ONE = fraction(1n, 1n);
const BACK = fraction(-1n, 1n);
/** How many lists of gears are kept while more are added, and how many are tried on the board. */
const KEPT = 14;
const EFFORT = [
  { width: 24, turns: 24, tries: 5, enough: 2 },
  { width: 90, turns: 48, tries: 14, enough: 1 },
];

/** Small gears are tried first. If they crowd the handle, the axles around it are put further out, counted in teeth. */
const ELBOW = [0, 36, 52];

/** @param {Wish} wish @returns {Machine} */
export function design(wish) {
  /** @type {unknown} */
  let reason;
  for (const elbow of ELBOW) {
    try {
      return attempt(wish, elbow);
    } catch (error) {
      if (!(error instanceof WishError)) throw error;
      reason ??= error;
    }
  }
  throw reason;
}

/** @param {Wish} wish @param {number} elbow @returns {Machine} */
function attempt(wish, elbow) {
  const limits = { most: mostTeeth(wish.build), within: wish.within, keep: 8 };
  const ring = ringReach(wish.build.axle);
  const order = wish.moves.map((_, i) => i).sort((a, b) => rank(move(a)) - rank(move(b)));
  /** @type {Draft[]} */
  let drafts = [{ speeds: [ONE], parts: [], joins: [], outs: new Array(wish.moves.length).fill(0), cost: 0 }];
  for (const index of order) {
    drafts = drafts.flatMap((d) => grow(d, index)).sort((a, b) => a.cost - b.cost);
    // Lists with the same gears in another order are the same list.
    const seen = new Set();
    drafts = drafts.filter((d) => {
      const key = d.parts.map((p) => `${p.axle}${p.kind}${p.teeth}`).join() + (d.lever?.places.map((p) => p.angle.toFixed(2)).join() ?? '');
      return !seen.has(key) && seen.add(key);
    }).slice(0, KEPT);
  }
  for (const { tries, enough, ...effort } of EFFORT) {
    /** @type {{ draft: Draft, placing: import('./place.js').Placing }[]} */
    const placed = [];
    for (const draft of drafts.slice(0, tries)) {
      const placing = place(toPlan(draft), wish.build, effort);
      if (placing) placed.push({ draft, placing });
      if (placed.length >= enough) break;
    }
    const best = placed.sort((a, b) => a.placing.cost + a.draft.cost - b.placing.cost - b.draft.cost)[0];
    if (best) return finish(best.draft, best.placing);
  }
  throw new WishError('The gears exist, but no way was found to fit them together. Ask for fewer things at once, or for smaller teeth.');

  /** @param {number} i */
  function move(i) {
    return /** @type {MoveWish} */ (wish.moves[i]);
  }

  /** The lever is the hardest to place, so it goes first, and fast things before slow ones, which can then build on them. @param {MoveWish} m */
  function rank(m) {
    if (m.kind === 'lever') return -1;
    const slow = m.kind === 'turn' ? Math.abs(Math.log(m.handle / m.turns)) : Math.abs(Math.log(m.handle));
    return m.kind === 'turn' ? slow : 100 + slow;
  }

  /** @param {Draft} draft @param {number} index @returns {Draft[]} */
  function grow(draft, index) {
    const m = move(index);
    if (m.kind === 'lever') return addLever(draft, index, m);
    if (m.kind === 'turn') {
      const goal = over(exactly(m.turns), exactly(m.handle));
      const grown = extend(draft, goal, m.way).map(({ draft: d, axle }) => ({ ...d, outs: d.outs.with(index, axle) }));
      if (grown.length === 0) throw tooFar(m.name, goal, draft);
      return grown;
    }
    const goal = over(ONE, exactly(m.handle));
    // The star turns against its disc.
    const way = m.way === 'any' ? 'any' : m.way === 'same' ? 'opposite' : 'same';
    const ready = draft.speeds.flatMap((s, axle) => (s && same(size(s), goal) && (way === 'any' || (s.up > 0n) === (way === 'same')) ? [{ draft, axle }] : []));
    const grown = [...ready, ...extend(draft, goal, way)].map(({ draft: d, axle }) => {
      const disc = d.parts.length;
      const star = d.speeds.length;
      // The axle of the star must also miss the gears that are on the axle of the disc.
      const widest = Math.max(0, ...d.parts.flatMap((p) => (p.axle === axle ? [reachOf(p) + ring + GAP] : [])));
      const go = stopGo(m.stops, wish.build.axle, widest);
      return {
        ...d,
        speeds: [...d.speeds, undefined],
        parts: [...d.parts, { axle, kind: /** @type {const} */ ('disc'), teeth: 0, go }, { axle: star, kind: /** @type {const} */ ('star'), teeth: 0, go }],
        joins: [...d.joins, { driver: disc, driven: disc + 1 }],
        outs: d.outs.with(index, star),
        cost: d.cost + 80 + widest / 3,
      };
    }).filter((d) => 2 * reachOf(/** @type {import('./place.js').Part} */ (d.parts.at(-1))) <= PAPER[wish.build.paper].width - 2 * EDGE && roomy(d));
    if (grown.length === 0) throw tooFar(m.name, goal, draft);
    return grown;
  }

  /** Adds gears until some axle has this speed. @param {Draft} draft @param {Fraction} goal @param {import('../wish/wish.js').Way} way */
  function extend(draft, goal, way) {
    return draft.speeds.flatMap((from, axle) => {
      if (!from) return [];
      const turned = from.up < 0n;
      const wanted = way === 'any' || !turned ? way : way === 'same' ? 'opposite' : 'same';
      // Being wrong adds up along the way, so what matters is how wrong the last axle is.
      const trains = findTrains(over(goal, size(from)), wanted, limits).filter((t) => t.off <= limits.within);
      return trains.map((train) => addTrain(draft, axle, train)).filter((grown) => roomy(grown.draft));
    });
  }

  /** How far a wheel reaches. @param {import('./place.js').Part} p */
  function reachOf(p) {
    return p.go ? (p.kind === 'disc' ? discReach(p.go) : p.go.star) : reach(p.teeth, wish.build.tooth);
  }

  /** Every axle goes right through, so no gear may reach the next axle. This is seen before anything is placed. @param {Draft} d */
  function roomy(d) {
    return d.joins.every(({ driver, driven }) => {
      const a = /** @type {import('./place.js').Part} */ (d.parts[driver]);
      const b = /** @type {import('./place.js').Part} */ (d.parts[driven]);
      const gap = a.go ? a.go.apart : apart(a.teeth, b.teeth, wish.build.tooth);
      return d.parts.every((p) => p === a || p === b || (p.axle !== a.axle && p.axle !== b.axle) || reachOf(p) + ring + GAP <= gap);
    });
  }

  /** @param {Draft} draft @param {number} axle @param {Train} train */
  function addTrain(draft, axle, train) {
    const d = { ...draft, speeds: [...draft.speeds], parts: [...draft.parts], joins: [...draft.joins], cost: draft.cost + train.cost };
    let at = axle;
    const push = (/** @type {number} */ driver, /** @type {number} */ teeth, /** @type {Fraction} */ speed) => {
      d.speeds.push(speed);
      d.parts.push({ axle: d.speeds.length - 1, kind: 'gear', teeth });
      d.joins.push({ driver, driven: d.parts.length - 1 });
      at = d.speeds.length - 1;
      return d.parts.length - 1;
    };
    for (const given of train.pairs) {
      const widest = Math.max(0, ...d.parts.flatMap((p) => (p.axle === at ? [reachOf(p)] : [])));
      const pair = stretch(given, Math.max((2 * (widest + ring + GAP)) / wish.build.tooth, at === 0 ? elbow : 0));
      d.cost += pair.driver + pair.driven - given.driver - given.driven;
      const speed = /** @type {Fraction} */ (d.speeds[at]);
      // A gear of the right size may already be there, and can push two things at once.
      let driver = d.parts.findIndex((p) => p.axle === at && p.kind === 'gear' && p.teeth === pair.driver && !leverUses(d, p));
      if (driver < 0) {
        d.parts.push({ axle: at, kind: 'gear', teeth: pair.driver });
        driver = d.parts.length - 1;
      } else d.cost -= pair.driver;
      const ratio = (/** @type {number} */ to) => times(times(speed, fraction(BigInt(pair.driver), BigInt(to))), BACK);
      if (pair.idler) driver = push(driver, pair.idler, ratio(pair.idler));
      push(driver, pair.driven, pair.idler ? times(ratio(pair.driven), BACK) : ratio(pair.driven));
    }
    return { draft: d, axle: at };
  }

  /**
   * Larger gears with the same speed, when the next axle would otherwise stand under a gear that is already there.
   * @param {import('../gears/train.js').Pair} pair @param {number} need  teeth the two must have together @returns {import('../gears/train.js').Pair}
   */
  function stretch(pair, need) {
    if (pair.idler) return { ...pair, idler: Math.max(pair.idler, Math.min(limits.most, Math.ceil(need - pair.driver))) };
    const { up, down } = fraction(BigInt(pair.driver), BigInt(pair.driven));
    const times = Math.ceil(need / Number(up + down));
    const driver = Number(up) * times;
    const driven = Number(down) * times;
    return pair.driver + pair.driven >= need || Math.max(driver, driven) > limits.most ? pair : { driver, driven };
  }

  /** The gear of the handle that the lever works with has its own neighbours. @param {Draft} d @param {import('./place.js').Part} p */
  function leverUses(d, p) {
    return d.lever !== undefined && d.parts.indexOf(p) < 2;
  }

  /** @param {Draft} draft @param {number} index @param {import('../wish/wish.js').LeverWish} m @returns {Draft[]} */
  function addLever(draft, index, m) {
    const speeds = m.speeds.map((s) => over(exactly(s.turns), exactly(s.handle)));
    const plans = findLevers(speeds, { ...limits, tooth: wish.build.tooth, axle: wish.build.axle }, 10);
    if (plans.length === 0) {
      throw new WishError(`No lever was found that gives ${m.name} those speeds. They may be too far apart: the fastest is ${tell(Math.max(...speeds.map(value)) / Math.min(...speeds.map(value)))} times the slowest.`);
    }
    return plans.map((lever) => {
      // Axles: the handle, the one the lever carries, the last one, then one for each place.
      const d = { ...draft, lever, speeds: [...draft.speeds, undefined, undefined, ...lever.places.map(() => undefined)], cost: draft.cost + lever.cost };
      const gear = (/** @type {number} */ axle, /** @type {number} */ teeth) => ({ axle, teeth, kind: /** @type {const} */ ('gear') });
      d.parts = [gear(0, lever.first), gear(1, lever.carried), ...lever.places.flatMap((p, i) => [gear(3 + i, p.reached), gear(3 + i, p.pushes)])];
      for (const teeth of new Set(lever.places.map((p) => p.last))) d.parts.push(gear(2, teeth));
      d.outs = d.outs.with(index, 2);
      if (m.way === 'same') {
        // Three pairs of gears turn it against the handle. One more pair turns it back.
        const last = d.parts.length;
        const teeth = Math.ceil((reach(Math.max(...lever.places.map((p) => p.last)), wish.build.tooth) + ring + GAP) / wish.build.tooth);
        d.speeds = [...d.speeds, undefined];
        d.parts = [...d.parts, gear(2, teeth), gear(d.speeds.length - 1, teeth)];
        d.joins = [...d.joins, { driver: last, driven: last + 1 }];
        d.outs = d.outs.with(index, d.speeds.length - 1);
        d.cost += 34 + 2 * teeth;
      }
      return d;
    });
  }

  /** @param {Draft} draft @returns {import('./place.js').Plan} */
  function toPlan({ speeds, parts, joins, outs, lever }) {
    const plan = { axles: speeds.length, parts, joins, outs };
    if (!lever) return plan;
    const arm = leverArm(lever);
    const first = /** @type {import('./lever.js').LeverPlace} */ (lever.places[0]).angle;
    const last = /** @type {import('./lever.js').LeverPlace} */ (lever.places.at(-1)).angle;
    const arc = Array.from({ length: Math.ceil((last - first) / 0.06) + 1 }, (_, i, all = Math.ceil((last - first) / 0.06)) => first + ((last - first) * i) / all);
    const on = (/** @type {number} */ r) => arc.map((a) => ({ x: r * Math.cos(a), y: r * Math.sin(a) }));
    const n = lever.places.length;
    const lastGears = parts.flatMap((p, i) => (p.axle === 2 && i >= 2 + 2 * n && i < 2 + 2 * n + new Set(lever.places.map((q) => q.last)).size ? [i] : []));
    /** @type {import('./place.js').Block} */
    const block = {
      spots: [{ axle: 0, x: 0, y: 0 }, { axle: 1, x: arm * Math.cos(first), y: arm * Math.sin(first) }, { axle: 2, ...lever.out }, ...lever.places.map((p, i) => ({ axle: 3 + i, ...p.at }))],
      layers: [[0, 1, ...lever.places.map((_, i) => 2 + 2 * i)], ...lastGears.map((g) => [g, ...lever.places.flatMap((p, i) => (p.last === parts[g]?.teeth ? [3 + 2 * i] : []))])],
      swept: on(arm),
      swings: { wheel: 1, axle: 1 },
      grips: [...on(arm), ...on(arm + GRIP / 2), ...on(arm + GRIP)],
    };
    return { ...plan, block };
  }

  /** @param {LeverPlan} lever */
  function leverArm(lever) {
    return (wish.build.tooth * (lever.first + lever.carried)) / 2;
  }

  /** @param {Draft} draft @param {import('./place.js').Placing} placing @returns {Machine} */
  function finish({ parts, joins, outs, lever }, { x, y, layer }) {
    const { tooth } = wish.build;
    const bottom = Math.min(...layer);
    /** @type {import('./machine.js').Wheel[]} */
    const wheels = parts.map((p, i) => ({ ...p, layer: /** @type {number} */ (layer[i]) - bottom }));
    let box = { left: 0, top: 0, right: 0, bottom: 0 };
    const include = (/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ r) => {
      box = { left: Math.min(box.left, px - r), top: Math.min(box.top, py - r), right: Math.max(box.right, px + r), bottom: Math.max(box.bottom, py + r) };
    };
    wheels.forEach((w) => include(/** @type {number} */ (x[w.axle]), /** @type {number} */ (y[w.axle]), w.go ? (w.kind === 'disc' ? discReach(w.go) : w.go.star) : reach(w.teeth, tooth)));
    const arm = lever ? leverArm(lever) : 0;
    if (lever) {
      const from = /** @type {number} */ (lever.places[0]?.angle);
      const to = /** @type {number} */ (lever.places.at(-1)?.angle);
      for (let i = 0; i <= 40; i++) {
        const a = from + ((to - from) * i) / 40;
        include(arm * Math.cos(a), arm * Math.sin(a), reach(lever.carried, tooth));
      }
    }
    // Lying on its side, the board may need fewer sheets.
    const tile = tileSize(PAPER[wish.build.paper]);
    const sheets = (/** @type {number} */ w, /** @type {number} */ h) => Math.ceil(w / tile.width) * Math.ceil(h / tile.height);
    const wide = box.right - box.left + 2 * MARGIN;
    const high = box.bottom - box.top + 2 * MARGIN;
    const turned = sheets(high, wide) < sheets(wide, high);
    if (turned) {
      [x, y] = [y.map((v) => -v), x];
      box = { left: -box.bottom, right: -box.top, top: box.left, bottom: box.right };
    }
    const shift = { x: MARGIN - box.left, y: MARGIN - box.top };
    const axles = x.map((v, i) => ({ name: i === 0 ? 'H' : /** @type {string} */ ('ABCDEFGIJKLMNOPQRSTUVWXYZ'[i - 1]), x: v + shift.x, y: /** @type {number} */ (y[i]) + shift.y }));
    const layers = Math.max(...wheels.map((w) => w.layer + (w.kind === 'disc' ? 2 : 1)));
    /** @type {Machine} */
    const machine = { wish, axles, wheels, joins, outs, layers, board: { width: box.right - box.left + 2 * MARGIN, height: box.bottom - box.top + 2 * MARGIN } };
    if (lever) {
      const index = wish.moves.findIndex((m) => m.kind === 'lever');
      const named = /** @type {import('../wish/wish.js').LeverWish} */ (wish.moves[index]).speeds;
      const spin = turned ? Math.PI / 2 : 0;
      machine.lever = {
        pivot: 0,
        swing: 1,
        arm,
        places: lever.places.map((p, i) => ({ name: /** @type {import('../wish/wish.js').Speed} */ (named[p.which]).name, angle: p.angle + spin, wheel: 2 + 2 * i })),
        rests: lever.rests.map((r) => r + spin),
        move: index,
      };
      const last = new Map(wheels.flatMap((w, i) => (w.axle === 2 && i >= 2 + 2 * lever.places.length ? [[w.teeth, i]] : [])).reverse().map(([t, i]) => [t, i]));
      machine.joins = [...joins, { driver: 0, driven: 1 }, ...lever.places.map((p, i) => ({ driver: 3 + 2 * i, driven: /** @type {number} */ (last.get(p.last)) }))];
    }
    return machine;
  }

  /** @param {string} name @param {Fraction} goal @param {Draft} draft */
  function tooFar(name, goal, draft) {
    const closest = draft.speeds.flatMap((s) => (s ? findTrains(over(goal, size(s)), 'any', limits).map((t) => value(times(t.speed, size(s)))) : []));
    const best = closest.sort((a, b) => Math.abs(Math.log(a / value(goal))) - Math.abs(Math.log(b / value(goal))))[0] ?? 1;
    const slow = value(goal) < 1;
    return new WishError(`The speed of ${name} is out of reach. Three pairs of gears come closest with ${slow ? `one turn for ${tell(1 / best)} turns` : `${tell(best)} turns for one turn`} of the handle.`);
  }
}

/** @param {number} n */
const tell = (n) => n.toLocaleString('en', { maximumSignificantDigits: 6 });
