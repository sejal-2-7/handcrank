/**
 * What happens when two cut-out shapes touch. Nothing here knows what a gear
 * is. A shape is only a line around some cardboard, and it turns on a pin.
 */

/**
 * @typedef {[number, number]} Point
 *
 * @typedef {object} Shape
 * @property {Float64Array} x
 * @property {Float64Array} y
 * @property {number} reach    the furthest corner
 *
 * @typedef {object} Body      everything that turns together in one layer
 * @property {number} x
 * @property {number} y
 * @property {Shape[]} shapes
 * @property {number} reach
 */

/** @param {Point[]} points @returns {Shape} */
export function shape(points) {
  return {
    x: Float64Array.from(points, (p) => p[0]),
    y: Float64Array.from(points, (p) => p[1]),
    reach: points.reduce((most, [x, y]) => Math.max(most, Math.hypot(x, y)), 0),
  };
}

/** @param {number} x @param {number} y @param {Point[][]} outlines @returns {Body} */
export function body(x, y, outlines) {
  const shapes = outlines.map(shape);
  return { x, y, shapes, reach: Math.max(...shapes.map((s) => s.reach)) };
}

/** The edges of a shape that could touch a round thing nearby, as x1 y1 x2 y2. @param {Shape} s @param {number} px @param {number} py @param {number} turn @param {number} cx @param {number} cy @param {number} reach */
function edgesNear(s, px, py, turn, cx, cy, reach) {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  // Moving the round thing is cheaper than turning every corner of the shape.
  const ox = (cx - px) * cos + (cy - py) * sin;
  const oy = (cy - py) * cos - (cx - px) * sin;
  const near = reach * reach;
  const n = s.x.length;
  /** @type {number[]} */
  const out = [];
  let x1 = /** @type {number} */ (s.x[n - 1]);
  let y1 = /** @type {number} */ (s.y[n - 1]);
  for (let i = 0; i < n; i++) {
    const x2 = /** @type {number} */ (s.x[i]);
    const y2 = /** @type {number} */ (s.y[i]);
    const dx = x2 - x1;
    const dy = y2 - y1;
    // The distance from the centre to the edge, not only to its ends.
    const along = Math.max(0, Math.min(1, ((ox - x1) * dx + (oy - y1) * dy) / (dx * dx + dy * dy || 1)));
    if ((x1 + dx * along - ox) ** 2 + (y1 + dy * along - oy) ** 2 <= near) {
      out.push(px + x1 * cos - y1 * sin, py + x1 * sin + y1 * cos, px + x2 * cos - y2 * sin, py + x2 * sin + y2 * cos);
    }
    x1 = x2;
    y1 = y2;
  }
  return out;
}

/** Do two bodies overlap, when each is turned by so much? @param {Body} a @param {number} turnA @param {Body} b @param {number} turnB */
export function clash(a, turnA, b, turnB) {
  const gap = Math.hypot(a.x - b.x, a.y - b.y);
  if (gap >= a.reach + b.reach) return false;
  for (const s of a.shapes) {
    for (const t of b.shapes) {
      if (gap >= s.reach + t.reach) continue;
      const e = edgesNear(s, a.x, a.y, turnA, b.x, b.y, t.reach);
      if (e.length === 0) continue;
      const f = edgesNear(t, b.x, b.y, turnB, a.x, a.y, s.reach);
      for (let i = 0; i < e.length; i += 4) {
        for (let j = 0; j < f.length; j += 4) {
          if (cross(e, i, f, j)) return true;
        }
      }
    }
  }
  return false;
}

/** @param {number[]} e @param {number} i @param {number[]} f @param {number} j */
function cross(e, i, f, j) {
  const ax = /** @type {number} */ (e[i]), ay = /** @type {number} */ (e[i + 1]), bx = /** @type {number} */ (e[i + 2]), by = /** @type {number} */ (e[i + 3]);
  const cx = /** @type {number} */ (f[j]), cy = /** @type {number} */ (f[j + 1]), dx = /** @type {number} */ (f[j + 2]), dy = /** @type {number} */ (f[j + 3]);
  if (Math.max(ax, bx) < Math.min(cx, dx) || Math.max(cx, dx) < Math.min(ax, bx) || Math.max(ay, by) < Math.min(cy, dy) || Math.max(cy, dy) < Math.min(ay, by)) return false;
  const side = (/** @type {number} */ ox, /** @type {number} */ oy, /** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ qx, /** @type {number} */ qy) => (px - ox) * (qy - oy) - (py - oy) * (qx - ox);
  return side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0;
}

/** The smallest movement that is looked at first, in mm. */
const FINE = 0.07;

/**
 * Turns one body, which may push the other round. The other one only moves
 * when it is pushed, and then no further than it must.
 */
export class Push {
  /** @param {Body} driver @param {Body} follower @param {number} [from]  where the driver starts */
  constructor(driver, follower, from = 0) {
    this.driver = driver;
    this.follower = follower;
    this.turned = from;
    /** @type {number | undefined} the angle of the follower, or undefined if it does not fit at all */
    this.followed = this.#fit(from);
  }

  /** Somewhere the follower fits. @param {number} turn */
  #fit(turn) {
    // Finer than the slack between two well cut teeth.
    const steps = Math.ceil((2 * Math.PI * this.follower.reach) / FINE);
    for (let i = 0; i < steps; i++) {
      const angle = (2 * Math.PI * i) / steps;
      if (!clash(this.driver, turn, this.follower, angle)) return angle;
    }
    return undefined;
  }

  /**
   * @param {number} turn  where the driver goes next; a small step
   * @param {number} [limit]  how far one step may push before it counts as jammed
   * @returns {boolean} false when it is jammed
   */
  to(turn, limit = 0.12) {
    if (this.followed === undefined) return false;
    if (clash(this.driver, turn, this.follower, this.followed)) {
      const step = FINE / this.follower.reach;
      let free = 0;
      for (let i = 1; i * step <= limit && !free; i++) {
        if (!clash(this.driver, turn, this.follower, this.followed + i * step)) free = i * step;
        else if (!clash(this.driver, turn, this.follower, this.followed - i * step)) free = -i * step;
      }
      if (!free) return false;
      let stuck = free - Math.sign(free) * step;
      for (let i = 0; i < 18; i++) {
        const middle = (free + stuck) / 2;
        if (clash(this.driver, turn, this.follower, this.followed + middle)) stuck = middle;
        else free = middle;
      }
      this.followed += free;
    }
    this.turned = turn;
    return true;
  }

  /** How far the follower can be wiggled by hand just now, both ways added. @param {number} [most] */
  play(most = 0.5) {
    if (this.followed === undefined) return 0;
    let total = 0;
    for (const way of [1, -1]) {
      let free = 0;
      const step = most / 250;
      while (free < most && !clash(this.driver, this.turned, this.follower, this.followed + way * (free + step))) free += step;
      total += free;
    }
    return total;
  }
}
