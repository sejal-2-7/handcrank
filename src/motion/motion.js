/**
 * Where every wheel points, for any turn of the handle and any place of the
 * lever. This is worked out from the numbers of teeth, so it is quick enough
 * to draw. The checker in src/check does not use it.
 */

import { starAngle } from '../shape/stopgo.js';

/** @typedef {import('../plan/machine.js').Machine} Machine @typedef {import('../plan/machine.js').Wheel} Wheel */

const TURN = 2 * Math.PI;
/** @template T @param {T[]} list @param {number} i */
const at = (list, i) => /** @type {T} */ (list[i]);

export class Motion {
  /** @param {Machine} machine */
  constructor(machine) {
    this.machine = machine;
    /** Radians since the start. */
    this.handle = 0;
    /** Which place the lever is in, or -1 when it rests between two. */
    this.place = machine.lever ? 0 : -1;
    this.leverAngle = machine.lever?.places[0]?.angle ?? 0;
    /** How each wheel is glued to its axle. */
    this.glued = machine.wheels.map(() => 0);
    /** Of the axle that the lever drives, while nothing drives it. */
    this.held = 0;
    /** How many teeth further the gears met when the lever was last moved. */
    this.skipped = 0;
    /** @type {number[]} */
    this.turned = [];
    this.#solve();
    // Stop-and-go wheels start in the middle of a wait.
    for (const { driver, driven } of machine.joins) {
      const disc = at(machine.wheels, driver);
      if (disc.kind === 'disc') this.glued[driver] = this.#towards(driver, driven) + Math.PI - at(this.turned, disc.axle);
    }
    this.#solve();
  }

  /** @param {number} handle in radians */
  turn(handle) {
    this.handle = handle;
    this.#solve();
  }

  /** Puts the lever in a place, or in a rest, counted from 0. @param {number} place @param {number} [rest] */
  shift(place, rest = 0) {
    const { lever } = this.machine;
    if (!lever) return;
    this.held = at(this.turned, 2);
    this.place = place;
    this.skipped = 0;
    this.leverAngle = place >= 0 ? at(lever.places, place).angle : at(lever.rests, rest);
    this.#solve();
    if (place < 0) return;
    // The teeth meet wherever they first fit. Take the spot closest to where the last axle was left.
    const { reached, pushes, last } = this.#path(place);
    const tooth = (TURN / at(this.machine.wheels, reached).teeth) * (at(this.machine.wheels, pushes).teeth / at(this.machine.wheels, last).teeth);
    this.skipped = Math.round((at(this.turned, 2) - this.held) / tooth);
    this.#solve();
  }

  /** The angle of a wheel. @param {number} wheel */
  angle(wheel) {
    return at(this.turned, at(this.machine.wheels, wheel).axle) + at(this.glued, wheel);
  }

  /** Where an axle is. Only the one on the lever ever moves. @param {number} axle */
  spot(axle) {
    const { axles, lever } = this.machine;
    if (!lever || axle !== lever.swing) return at(axles, axle);
    const pivot = at(axles, lever.pivot);
    return { x: pivot.x + lever.arm * Math.cos(this.leverAngle), y: pivot.y + lever.arm * Math.sin(this.leverAngle) };
  }

  /** @param {number} place */
  #path(place) {
    const { lever, joins } = this.machine;
    const reached = at(/** @type {import('../plan/machine.js').Lever} */ (lever).places, place).wheel;
    const last = /** @type {import('../plan/machine.js').Join} */ (joins.find((j) => j.driver === reached + 1)).driven;
    return { reached, pushes: reached + 1, last };
  }

  /** The direction from one wheel to another. @param {number} a @param {number} b */
  #towards(a, b) {
    const from = this.spot(at(this.machine.wheels, a).axle);
    const to = this.spot(at(this.machine.wheels, b).axle);
    return Math.atan2(to.y - from.y, to.x - from.x);
  }

  /** The angle of `b` when its teeth are between those of `a`. @param {number} a @param {number} b */
  #meet(a, b) {
    const way = this.#towards(a, b);
    const teeth = ((way - this.angle(a)) * at(this.machine.wheels, a).teeth) / TURN;
    return way + Math.PI + ((teeth - 0.5) * TURN) / at(this.machine.wheels, b).teeth;
  }

  #solve() {
    const { machine, turned } = this;
    const { lever } = machine;
    turned[0] = this.handle;
    const set = (/** @type {number} */ wheel, /** @type {number} */ angle) => {
      turned[at(machine.wheels, wheel).axle] = angle - at(this.glued, wheel);
    };
    if (lever) {
      set(1, this.#meet(0, 1));
      if (this.place >= 0) {
        const { reached, pushes, last } = this.#path(this.place);
        const { teeth } = at(machine.wheels, reached);
        set(reached, this.#meet(1, reached) + (this.skipped * TURN) / teeth);
        set(last, this.#meet(pushes, last));
      } else turned[2] = this.held;
      // The other gears of the lever are pushed round backwards by the last axle.
      lever.places.forEach((_, i) => {
        if (i === this.place) return;
        const { pushes, last } = this.#path(i);
        set(pushes, this.#meet(last, pushes));
      });
    }
    for (const { driver, driven } of machine.joins) {
      if (lever && (driven === 1 || (driver >= 2 && driver < 2 + 2 * lever.places.length))) continue;
      const wheel = at(machine.wheels, driver);
      if (wheel.go) {
        const way = this.#towards(driver, driven);
        set(driven, way + Math.PI + starAngle(wheel.go, this.angle(driver) - way));
      } else set(driven, this.#meet(driver, driven));
    }
  }
}
