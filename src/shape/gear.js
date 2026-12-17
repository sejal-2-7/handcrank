/**
 * The outline of a gear, in millimetres, with the axle at 0,0 and the middle
 * of a tooth pointing along +x.
 *
 * The sides of the teeth are involutes: the curve drawn by the end of a string
 * as it unwinds from a circle. Two wheels with that curve push each other
 * evenly, whatever their sizes, so any gear here works with any other.
 */

/** @typedef {[number, number]} Point */

/** Steeper than the usual 20 degrees, so that a gear of 12 teeth is still strong at the root. */
export const PRESSURE = (25 * Math.PI) / 180;
/** The fewest teeth that work with that angle. */
export const FEWEST = 12;

const involute = (/** @type {number} */ a) => Math.tan(a) - a;

/**
 * How far a gear reaches, for a tooth size and a number of teeth.
 * The tooth size (the "module") is the width of the gear shared over its teeth.
 * @param {number} teeth @param {number} size
 */
export const reach = (teeth, size) => (size * teeth) / 2 + size;

/** How far apart two axles must be for their gears to meet. @param {number} a @param {number} b @param {number} size */
export const apart = (a, b, size) => (size * (a + b)) / 2;

/**
 * @param {number} teeth
 * @param {number} size
 * @param {number} slack  how much thinner each tooth is cut, so that rough cutting still turns
 * @returns {Point[]}
 */
export function gearOutline(teeth, size, slack) {
  const pitch = (size * teeth) / 2;
  const base = pitch * Math.cos(PRESSURE);
  const tip = pitch + size;
  const root = pitch - 1.25 * size;
  const half = ((Math.PI * size) / 2 - slack) / (2 * pitch) + involute(PRESSURE);
  const start = Math.max(base, root);
  /** @type {Point[]} */
  const side = [];
  if (root < base) side.push([root, half]);
  const steps = 7;
  for (let i = 0; i <= steps; i++) {
    // More points near the bottom, where the curve bends most.
    const r = start + (tip - start) * (i / steps) ** 1.6;
    side.push([r, half - involute(Math.acos(Math.min(1, base / r)))]);
  }
  /** @type {Point[]} */
  const outline = [];
  for (let t = 0; t < teeth; t++) {
    const middle = (2 * Math.PI * t) / teeth;
    for (const [r, a] of side) outline.push([r * Math.cos(middle - a), r * Math.sin(middle - a)]);
    for (const [r, a] of side.toReversed()) outline.push([r * Math.cos(middle + a), r * Math.sin(middle + a)]);
  }
  return outline;
}
