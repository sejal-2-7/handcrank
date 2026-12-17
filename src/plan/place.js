/**
 * Finds a spot and a layer for every wheel.
 *
 * Each new axle has to stand at a fixed distance from the one that drives it,
 * so it can go anywhere on a circle. Each choice limits the next. Many half
 * built machines are kept at once, the neat ones go on, and the rest are dropped.
 */

import { apart, reach } from '../shape/gear.js';
import { discReach } from '../shape/stopgo.js';
import { GAP, GRIP, MARGIN, ringReach } from './machine.js';

/**
 * @typedef {import('./machine.js').Join} Join
 * @typedef {import('../shape/stopgo.js').StopGo} StopGo
 *
 * @typedef {{ axle: number, kind: 'gear' | 'disc' | 'star', teeth: number, go?: StopGo }} Part  a wheel that has no layer yet
 *
 * @typedef {object} Block  axles and wheels whose places are already known, such as those of the lever
 * @property {{ axle: number, x: number, y: number }[]} spots
 * @property {number[][]} layers  groups of wheels; those in one group share a layer
 * @property {{ x: number, y: number }[]} swept  where an axle passes while the lever moves
 * @property {{ wheel: number, axle: number } | undefined} swings  the gear that passes there
 * @property {{ x: number, y: number }[]} grips  where the end of the lever passes
 *
 * @typedef {object} Plan
 * @property {number} axles
 * @property {Part[]} parts
 * @property {Join[]} joins  the ones still to place; each drives an axle that has no spot yet
 * @property {number[]} outs
 * @property {Block} [block]
 *
 * @typedef {object} Placing
 * @property {number[]} x
 * @property {number[]} y
 * @property {number[]} layer  of each wheel, or -1
 * @property {number} cost
 */

export const LAYERS = 6;
/** Two hands at the front need this much between them. */
const HANDS = 48;

/**
 * @param {Plan} plan
 * @param {{ tooth: number, axle: number }} build
 * @param {{ width: number, turns: number }} effort  how many half built machines are kept, and how many angles are tried
 * @returns {Placing | undefined}
 */
export function place(plan, { tooth, axle }, { width, turns }) {
  const { parts, joins, block, outs } = plan;
  const ring = ringReach(axle);
  const reaches = parts.map((p) => (p.go ? (p.kind === 'disc' ? discReach(p.go) : p.go.star) : reach(p.teeth, tooth)));
  const mate = (/** @type {number} */ a, /** @type {number} */ b) => joins.some((j) => (j.driver === a && j.driven === b) || (j.driver === b && j.driven === a));
  const isOut = new Set(outs);

  let states = beginnings();
  for (const { driver, driven } of joins) {
    const from = part(driver).axle;
    const to = part(driven).axle;
    const { go } = part(driver);
    const gap = go ? go.apart : apart(part(driver).teeth, part(driven).teeth, tooth);
    /** @type {Placing[]} */
    const next = [];
    for (const state of states) {
      const set = state.layer[driver] ?? -1;
      for (const layer of set >= 0 ? [set] : Array.from({ length: LAYERS }, (_, i) => i)) {
        const turned = { ...state, layer: state.layer.with(driver, layer).with(driven, layer) };
        if (set < 0 && !clear(turned, driver)) continue;
        for (let t = 0; t < turns; t++) {
          const angle = (2 * Math.PI * t) / turns;
          const x = at(state.x, from) + gap * Math.cos(angle);
          const y = at(state.y, from) + gap * Math.sin(angle);
          const grown = { ...turned, x: state.x.with(to, x), y: state.y.with(to, y) };
          if (!standsFree(grown, to) || !clear(grown, driven)) continue;
          grown.cost = cost(grown);
          next.push(grown);
        }
      }
    }
    next.sort((a, b) => a.cost - b.cost);
    states = varied(next);
    if (states.length === 0) return undefined;
  }
  return states[0];

  /** @param {number} i */
  function part(i) {
    return /** @type {Part} */ (parts[i]);
  }

  /** @returns {Placing[]} */
  function beginnings() {
    const x = new Array(plan.axles).fill(NaN);
    const y = new Array(plan.axles).fill(NaN);
    const layer = new Array(parts.length).fill(-1);
    x[0] = y[0] = 0;
    if (!block) return [{ x, y, layer, cost: 0 }];
    for (const spot of block.spots) {
      x[spot.axle] = spot.x;
      y[spot.axle] = spot.y;
    }
    /** @type {Placing[]} */
    const all = [];
    const fill = (/** @type {number} */ group, /** @type {number[]} */ layers) => {
      if (group === block.layers.length) {
        const state = { x, y, layer: layers, cost: 0 };
        state.cost = cost(state);
        all.push(state);
        return;
      }
      const wheels = /** @type {number[]} */ (block.layers[group]);
      for (let z = 0; z < Math.min(LAYERS, block.layers.length + 2); z++) {
        if (layers.includes(z)) continue;
        fill(group + 1, layers.map((l, i) => (wheels.includes(i) ? z : l)));
      }
    };
    fill(0, layer);
    return all.sort((a, b) => a.cost - b.cost);
  }

  /** The layers a wheel fills. The big disc of a stop-and-go pair sits on top of the small one. @param {number} wheel @param {number} layer */
  function fills(wheel, layer) {
    return part(wheel).kind === 'disc' ? [layer, layer + 1] : [layer];
  }

  /** Is there room for this wheel? @param {Placing} s @param {number} wheel */
  function clear(s, wheel) {
    const own = part(wheel).axle;
    const x = at(s.x, own);
    const y = at(s.y, own);
    const r = at(reaches, wheel);
    const layers = fills(wheel, at(s.layer, wheel));
    if (layers.some((z) => z >= LAYERS)) return false;
    // The hollows of a star make room for the axle it works with.
    const partner = part(wheel).kind === 'star' ? part(joins.find((j) => j.driven === wheel)?.driver ?? wheel).axle : own;
    for (let a = 0; a < plan.axles; a++) {
      if (a === own || a === partner || a === block?.swings?.axle || Number.isNaN(at(s.x, a))) continue;
      if (Math.hypot(at(s.x, a) - x, at(s.y, a) - y) < r + ring + GAP) return false;
    }
    for (let w = 0; w < parts.length; w++) {
      if (w === wheel || at(s.layer, w) < 0 || w === block?.swings?.wheel) continue;
      if (!fills(w, at(s.layer, w)).some((z) => layers.includes(z))) continue;
      const other = part(w).axle;
      if (other === own) return false;
      if (Number.isNaN(at(s.x, other)) || mate(w, wheel)) continue;
      if (Math.hypot(at(s.x, other) - x, at(s.y, other) - y) < r + at(reaches, w) + GAP) return false;
    }
    if (block?.swings) {
      const near = r + ring + GAP;
      const gear = layers.includes(at(s.layer, block.swings.wheel)) ? r + at(reaches, block.swings.wheel) + GAP : 0;
      if (block.swept.some((p) => Math.hypot(p.x - x, p.y - y) < Math.max(near, gear))) return false;
    }
    return true;
  }

  /** Is there room for this axle? @param {Placing} s @param {number} axle */
  function standsFree(s, axle) {
    const x = at(s.x, axle);
    const y = at(s.y, axle);
    for (let w = 0; w < parts.length; w++) {
      if (at(s.layer, w) < 0 || part(w).axle === axle || part(w).axle === block?.swings?.axle || joins.some((j) => j.driven === w && part(j.driver).axle === axle)) continue;
      if (Number.isNaN(at(s.x, part(w).axle))) continue;
      if (Math.hypot(at(s.x, part(w).axle) - x, at(s.y, part(w).axle) - y) < at(reaches, w) + ring + GAP) return false;
    }
    for (let a = 0; a < plan.axles; a++) {
      if (a === axle || Number.isNaN(at(s.x, a)) || a === block?.swings?.axle) continue;
      const need = isOut.has(axle) && isOut.has(a) ? HANDS : 2 * ring + GAP;
      if (Math.hypot(at(s.x, a) - x, at(s.y, a) - y) < need) return false;
    }
    if (block?.swings) {
      const gear = at(reaches, block.swings.wheel) + ring + GAP;
      if (block.swept.some((p) => Math.hypot(p.x - x, p.y - y) < gear)) return false;
      if (isOut.has(axle) && block.grips.some((p) => Math.hypot(p.x - x, p.y - y) < 36)) return false;
    }
    return true;
  }

  /** A small board is easier to make, and so is a thin one. @param {Placing} s */
  function cost(s) {
    let left = 0, right = 0, top = 0, bottom = 0, layers = 0;
    for (let w = 0; w < parts.length; w++) {
      const x = at(s.x, part(w).axle);
      if (Number.isNaN(x) || at(s.layer, w) < 0) continue;
      const y = at(s.y, part(w).axle);
      const r = at(reaches, w);
      left = Math.min(left, x - r);
      right = Math.max(right, x + r);
      top = Math.min(top, y - r);
      bottom = Math.max(bottom, y + r);
      layers = Math.max(layers, ...fills(w, at(s.layer, w)).map((z) => z + 1));
    }
    return ((right - left) * (bottom - top)) / 100 + 60 * layers;
  }

  /** Keeps the best, but not a hundred that look alike. @param {Placing[]} sorted */
  function varied(sorted) {
    /** @type {Map<string, number>} */
    const seen = new Map();
    const out = [];
    for (const s of sorted) {
      const key = s.layer.join();
      const n = seen.get(key) ?? 0;
      if (n >= width / 4) continue;
      seen.set(key, n + 1);
      out.push(s);
      if (out.length >= width) break;
    }
    return out;
  }
}

/** @param {number[]} list @param {number} i */
const at = (list, i) => /** @type {number} */ (list[i]);

export { GRIP, MARGIN };
