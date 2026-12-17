/** Every piece that has to be cut out, to make the machine for real. */

import { GRIP, ringReach } from '../plan/machine.js';
import { gearOutline } from './gear.js';
import { circle, discReach, holderOutline, starOutline } from './stopgo.js';

/**
 * @typedef {import('./gear.js').Point} Point
 * @typedef {import('../plan/machine.js').Machine} Machine
 *
 * @typedef {object} Part
 * @property {'Gear' | 'Star' | 'Holder' | 'Disc' | 'Ring' | 'Arm' | 'Hand' | 'Crank'} kind
 * @property {string} label    what is written on it: the axle, and the layer counted from 1 at the back
 * @property {string} note
 * @property {Point[]} outline with the axle at 0,0
 * @property {Point[][]} holes the first one is for the axle
 * @property {Point[]} [guide] a thin line that shows where another piece is glued
 */

/** @param {Point[]} points @param {number} angle @returns {Point[]} */
export const spun = (points, angle) => points.map(([x, y]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]);

/** A strip with round ends. @param {number} from @param {number} to @param {number} half @returns {Point[]} */
export function strip(from, to, half) {
  const end = (/** @type {number} */ x, /** @type {number} */ start) =>
    Array.from({ length: 13 }, (_, i) => /** @type {Point} */ ([x + half * Math.cos(start + (Math.PI * i) / 12), half * Math.sin(start + (Math.PI * i) / 12)]));
  return [...end(to, -Math.PI / 2), ...end(from, Math.PI / 2)];
}

/** A pointer, with its tip along +x. @param {number} length @returns {Point[]} */
function pointer(length) {
  const back = Array.from({ length: 25 }, (_, i) => {
    const a = 0.45 + ((2 * Math.PI - 0.9) * i) / 24;
    return /** @type {Point} */ ([8 * Math.cos(a), 8 * Math.sin(a)]);
  });
  return [...back, [length - 11, -3.5], [length - 11, -7], [length, 0], [length - 11, 7], [length - 11, 3.5]];
}

/** Where the peg goes through the lever, from its pivot: just past the stick it carries. @param {number} arm */
export const pegAt = (arm) => arm + 18;

/** How long the hand of each output may be. @param {Machine} machine @param {number} index */
export function handLength(machine, index) {
  const own = machine.axles[machine.outs[index] ?? 0];
  if (!own) return 24;
  const others = machine.outs.flatMap((o, i) => (i === index ? [] : [machine.axles[o]]));
  const nearest = Math.min(110, ...others.map((a) => (a ? Math.hypot(a.x - own.x, a.y - own.y) : 110)));
  let length = Math.min(44, nearest / 2 - 1);
  if (machine.lever) length = Math.min(length, 24);
  return length;
}

/** @param {Machine} machine @returns {Part[]} */
export function cutParts(machine) {
  const { wish, axles, wheels, outs, layers, lever } = machine;
  const { tooth, slack, axle } = wish.build;
  const hole = circle(axle / 2, 0, 0, 32);
  /** @type {Part[]} */
  const parts = [];
  const name = (/** @type {number} */ i) => axles[i]?.name ?? '?';
  /** Which layers of which axle are filled. @type {Set<string>} */
  const full = new Set();
  const add = (/** @type {Part} */ part) => {
    parts.push(part);
    full.add(part.label);
  };
  for (const w of wheels) {
    const label = `${name(w.axle)}${w.layer + 1}`;
    if (w.kind === 'gear') add({ kind: 'Gear', label, note: `${w.teeth} teeth`, outline: gearOutline(w.teeth, tooth, slack), holes: [hole] });
    else if (w.go && w.kind === 'star') add({ kind: 'Star', label, note: `${w.go.steps} stops`, outline: starOutline(w.go), holes: [hole] });
    else if (w.go) {
      const holder = holderOutline(w.go);
      add({ kind: 'Holder', label, note: 'holds the star', outline: holder, holes: [hole] });
      const pin = circle(w.go.pin / 2, w.go.arm, 0, 32);
      add({ kind: 'Disc', label: `${name(w.axle)}${w.layer + 2}`, note: 'carries the pin', outline: circle(discReach(w.go), 0, 0, 72), holes: [hole, pin], guide: holder });
    }
  }
  const ring = circle(ringReach(axle) - 0.5, 0, 0, 32);
  for (let a = 0; a < axles.length; a++) {
    for (let z = 1; z <= layers; z++) {
      const label = `${name(a)}${z}`;
      if (!full.has(label)) add({ kind: 'Ring', label, note: '', outline: ring, holes: [hole] });
    }
  }
  if (lever) {
    const holes = [hole, circle(axle / 2, lever.arm, 0, 32)];
    const outline = strip(0, lever.arm + GRIP, 11);
    parts.push({ kind: 'Arm', label: 'Lever, front', note: '', outline, holes: [...holes, circle(axle / 2, pegAt(lever.arm), 0, 32)] });
    parts.push({ kind: 'Arm', label: 'Lever, back', note: '', outline: strip(0, lever.arm, 11), holes });
  }
  outs.forEach((o, i) => {
    parts.push({ kind: 'Hand', label: name(o), note: wish.moves[i]?.name ?? '', outline: pointer(handLength(machine, i)), holes: [hole] });
  });
  parts.push({ kind: 'Crank', label: 'Handle', note: '', outline: strip(0, 42, 10), holes: [hole, circle(axle / 2, 42, 0, 32)] });
  return parts;
}

/**
 * The slot in both boards that the axle on the lever moves along.
 * @param {Machine} machine @returns {Point[]}
 */
export function slotOutline({ axles, lever, wish }) {
  const pivot = axles[0];
  if (!lever || !pivot) return [];
  const half = wish.build.axle / 2 + 0.5;
  const from = /** @type {number} */ (lever.places[0]?.angle);
  const to = /** @type {number} */ (lever.places.at(-1)?.angle);
  const on = (/** @type {number} */ r, /** @type {number} */ a) => /** @type {Point} */ ([pivot.x + r * Math.cos(a), pivot.y + r * Math.sin(a)]);
  const n = 40;
  const end = (/** @type {number} */ a, /** @type {number} */ way) => {
    const [cx, cy] = on(lever.arm, a);
    return Array.from({ length: 9 }, (_, i) => /** @type {Point} */ ([cx + half * Math.cos(a + way * (Math.PI * i) / 8), cy + half * Math.sin(a + way * (Math.PI * i) / 8)]));
  };
  const along = (/** @type {number} */ r) => Array.from({ length: n + 1 }, (_, i) => on(r, from + ((to - from) * i) / n));
  return [...along(lever.arm + half), ...end(to, 1).slice(1, -1), ...along(lever.arm - half).reverse(), ...end(from, -1).reverse().slice(1, -1)];
}
