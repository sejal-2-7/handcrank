/**
 * The stop-and-go pair (clockmakers call it a Geneva drive). A pin on a
 * turning disc slips into a slot of the star, carries it one step, and leaves.
 * Until the pin comes back, the rim of a smaller disc sits in a hollow of the
 * star and stops it from moving.
 */

/** @typedef {import('./gear.js').Point} Point */

/** Cardboard left between a slot and the hollow beside it, in millimetres. */
const WALL = 4.5;
/** Room around everything that slides. */
const ROOM = 0.4;

/** With more stops the star comes so close to the other stick that it would have to be larger than a sheet of paper. */
export const STOPS = { fewest: 4, most: 8 };

/**
 * @typedef {object} StopGo
 * @property {number} steps    stops in one whole turn of the star
 * @property {number} apart    between the two axles
 * @property {number} arm      from the axle to the pin
 * @property {number} pin      how thick the pin is
 * @property {number} star     how far the star reaches
 * @property {number} rim      the disc that holds the star still
 */

/** The smallest pair that stays strong. The pin is a bit of the same stick as the axles. @param {number} steps @param {number} pin @param {number} [room]  the axles may have to be further apart than that */
export function stopGo(steps, pin, room = 0) {
  const a = Math.PI / steps;
  // The holding disc needs a useful size, the big disc must not reach the axle of the star,
  // and the points of the star must leave some cardboard around the axle of the disc.
  const apart = Math.ceil(Math.max((pin + WALL + 17) / Math.sin(a), (pin + 12) / (1 - Math.sin(a)), (pin / 2 + 2.7) / (1 - Math.cos(a)), 64, room));
  const arm = apart * Math.sin(a);
  return { steps, apart, arm, pin, star: apart * Math.cos(a), rim: arm - pin / 2 - ROOM - WALL };
}

/** How far the turning disc reaches. @param {StopGo} g */
export const discReach = (g) => g.arm + g.pin / 2 + 5;

/** The star, with a slot pointing along +x. @param {StopGo} g @returns {Point[]} */
export function starOutline(g) {
  const { steps, apart, star, rim } = g;
  const half = g.pin / 2 + ROOM;
  const bottom = apart - g.arm - g.pin / 2 - 1.5;
  const hollow = rim + ROOM;
  const turn = Math.PI / steps;
  /** Half of one step, from the middle of the slot to the middle of the hollow. @type {Point[]} */
  const side = [[bottom, 0], [bottom + half * 0.3, half * 0.72], [bottom + half, half], [Math.sqrt(star ** 2 - half ** 2), half]];
  // Round the corner on the rim of the star, then along the hollow.
  const cx = apart * Math.cos(turn);
  const cy = apart * Math.sin(turn);
  // Where the circle of the star and the circle of the hollow cross, seen from the axle of the star.
  const open = Math.acos((apart ** 2 + star ** 2 - hollow ** 2) / (2 * apart * star));
  const corner = turn - open;
  side.push([star * Math.cos(corner), star * Math.sin(corner)]);
  const back = Math.atan2(star * Math.sin(corner) - cy, star * Math.cos(corner) - cx);
  const middle = turn + Math.PI;
  const from = back < 0 ? back + 2 * Math.PI : back;
  for (let i = 1; i <= 14; i++) {
    const at = from + ((middle - from) * i) / 14;
    side.push([cx + hollow * Math.cos(at), cy + hollow * Math.sin(at)]);
  }
  /** @type {Point[]} */
  const outline = [];
  for (let k = 0; k < steps; k++) {
    const angle = 2 * turn * k;
    const spin = (/** @type {Point} */ [x, y]) => /** @type {Point} */ ([x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]);
    const mirrored = side.slice(1).map(([x, y]) => /** @type {Point} */ ([x, -y]));
    outline.push(...mirrored.slice(0, -1).toReversed().map(spin), ...side.map(spin));
  }
  return outline;
}

/**
 * Where the star stands while the disc turns. Both angles are measured from the
 * line between the axles; the star turns the other way. One turn of the disc is one step.
 * @param {StopGo} g @param {number} disc
 */
export function starAngle(g, disc) {
  const round = Math.floor((disc + Math.PI) / (2 * Math.PI));
  const inTurn = disc - round * 2 * Math.PI;
  const step = (2 * Math.PI) / g.steps;
  const carried = Math.PI / 2 - Math.PI / g.steps;
  if (Math.abs(inTurn) >= carried) return -round * step - Math.sign(inTurn) * (step / 2);
  return -round * step - Math.atan2(g.arm * Math.sin(inTurn), g.apart - g.arm * Math.cos(inTurn));
}

/** @param {number} r @param {number} [x] @param {number} [y] @param {number} [corners] @returns {Point[]} */
export function circle(r, x = 0, y = 0, corners = 48) {
  return Array.from({ length: corners }, (_, i) => [x + r * Math.cos((2 * Math.PI * i) / corners), y + r * Math.sin((2 * Math.PI * i) / corners)]);
}

/**
 * The disc that holds the star still, with the pin pointing along +x. A bite is
 * taken out beside the pin for the points of the star to swing through. The
 * shape of the bite is found by letting the star swing and cutting what is hit.
 * @param {StopGo} g @returns {Point[]}
 */
export function holderOutline(g) {
  const corners = 240;
  const depth = new Array(corners).fill(g.rim);
  const star = starOutline(g);
  const carried = Math.PI / 2 - Math.PI / g.steps;
  for (let i = -400; i <= 400; i++) {
    const disc = (i / 400) * carried * 1.02;
    // A star points back at the disc, so a slot that faces it is at half a turn.
    const turned = Math.PI + starAngle(g, disc);
    for (const [px, py] of star) {
      const x = g.apart + px * Math.cos(turned) - py * Math.sin(turned);
      const y = px * Math.sin(turned) + py * Math.cos(turned);
      const r = Math.hypot(x, y);
      if (r >= g.rim + ROOM) continue;
      const at = (Math.atan2(y, x) - disc) / (2 * Math.PI);
      const place = (at - Math.floor(at)) * corners;
      for (const c of [Math.floor(place), Math.ceil(place)]) depth[c % corners] = Math.min(depth[c % corners], r - 2 * ROOM);
    }
  }
  return depth.map((r, i) => [r * Math.cos((2 * Math.PI * i) / corners), r * Math.sin((2 * Math.PI * i) / corners)]);
}
