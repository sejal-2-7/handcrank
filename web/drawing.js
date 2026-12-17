/** Draws the machine, and keeps it turning. One unit is one millimetre. */

import { Motion } from '../src/motion/motion.js';
import { gearOutline } from '../src/shape/gear.js';
import { handLength, slotOutline, strip } from '../src/shape/parts.js';
import { circle, discReach, holderOutline, starOutline } from '../src/shape/stopgo.js';
import { GRIP } from '../src/plan/machine.js';

/**
 * @typedef {import('../src/plan/machine.js').Machine} Machine
 * @typedef {import('../src/shape/gear.js').Point} Point
 */

/** One colour of card for each layer, from the back to the front. */
export const CARDS = ['#f6c445', '#ef6a4c', '#6bb8e6', '#f3f1e7', '#ee9ab5', '#f39a3d'];
const DEGREES = 180 / Math.PI;

/** @param {string} tag @param {Record<string, string | number>} [attributes] */
export function svg(tag, attributes = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

/** @param {Point[]} points */
const path = (points) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;

export class Drawing {
  /** @param {SVGSVGElement} stage @param {Machine} machine @param {(wheel: number) => void} picked */
  constructor(stage, machine, picked) {
    this.motion = new Motion(machine);
    this.machine = machine;
    const { board, wheels, axles, wish, outs, lever } = machine;
    const room = 34;
    stage.replaceChildren();
    stage.setAttribute('viewBox', `${-room} ${-room} ${board.width + 2 * room} ${board.height + 2 * room}`);
    stage.append(svg('rect', { class: 'board', width: board.width, height: board.height, rx: 2 }));
    if (lever) stage.append(svg('path', { class: 'slot', d: path(slotOutline(machine)) }));

    /** @type {{ node: SVGElement, at: () => { x: number, y: number }, angle: () => number }[]} */
    this.moving = [];
    const put = (/** @type {SVGElement} */ node, /** @type {number} */ axle, /** @type {() => number} */ angle) => {
      stage.append(node);
      this.moving.push({ node, at: () => this.motion.spot(axle), angle });
    };
    /** The drawn pieces of each wheel. @type {SVGElement[][]} */
    this.drawn = wheels.map(() => []);
    for (let layer = 0; layer < machine.layers; layer++) {
      wheels.forEach((w, i) => {
        const outline = w.layer === layer
          ? w.kind === 'gear' ? gearOutline(w.teeth, wish.build.tooth, wish.build.slack) : w.go && (w.kind === 'star' ? starOutline(w.go) : holderOutline(w.go))
          : w.kind === 'disc' && w.go && w.layer + 1 === layer ? circle(discReach(w.go)) : undefined;
        if (!outline) return;
        const node = svg('path', { class: 'wheel', d: path(outline), fill: CARDS[layer] ?? '#fff' });
        if (w.kind === 'disc' && w.layer < layer) node.setAttribute('fill-opacity', '0.45');
        node.addEventListener('click', () => picked(i));
        this.drawn[i]?.push(node);
        put(node, w.axle, () => this.motion.angle(i));
        if (w.kind === 'disc' && w.go && w.layer < layer) {
          const pin = svg('circle', { class: 'stick', r: w.go.pin / 2, cx: w.go.arm });
          this.drawn[i]?.push(pin);
          put(pin, w.axle, () => this.motion.angle(i));
        }
      });
    }
    axles.forEach((_, i) => put(svg('circle', { class: 'stick', r: wish.build.axle / 2 }), i, () => 0));
    if (lever) put(svg('path', { class: 'front', d: path(strip(0, lever.arm + GRIP, 11)), 'fill-opacity': 0.55 }), lever.pivot, () => this.motion.leverAngle);
    outs.forEach((o, i) => {
      const length = handLength(machine, i);
      put(svg('path', { class: 'front', d: `M0 -4L${length - 9} -3L${length - 9} -6.5L${length} 0L${length - 9} 6.5L${length - 9} 3L0 4A4 4 0 1 1 0 -4Z` }), o, () => (this.motion.turned[o] ?? 0) - Math.PI / 2);
    });
    this.crank = svg('path', { class: 'front crank', d: `${path(strip(0, 42, 9))}M47 0A5 5 0 1 0 37 0A5 5 0 1 0 47 0Z`, 'fill-rule': 'evenodd' });
    // It starts where it does not hide the lever.
    const from = lever ? this.motion.leverAngle + Math.PI : -Math.PI / 4;
    put(this.crank, 0, () => this.motion.handle + from);
    axles.forEach((a, i) => {
      const name = i === 0 ? 'Handle' : wish.moves[outs.indexOf(i)]?.name;
      const text = svg('text', { class: name ? 'caption' : 'letter', y: name ? 17 : 3 });
      text.textContent = name ? `${a.name}  ${name}` : a.name;
      put(text, i, () => 0);
    });
    this.start = [...this.motion.turned];
    this.draw();
  }

  draw() {
    for (const { node, at, angle } of this.moving) {
      const { x, y } = at();
      node.setAttribute('transform', `translate(${x.toFixed(3)} ${y.toFixed(3)}) rotate(${(angle() * DEGREES).toFixed(3)})`);
    }
  }

  /** @param {number} handle in radians */
  turn(handle) {
    this.motion.turn(handle);
    this.draw();
  }

  /** How often each thing has gone round. @param {number} index */
  turns(index) {
    const axle = this.machine.outs[index] ?? 0;
    return ((this.motion.turned[axle] ?? 0) - (this.start[axle] ?? 0)) / (2 * Math.PI);
  }

  /** Makes everything pale that does not belong to the path. @param {Set<number>} wheels */
  show(wheels) {
    this.drawn.forEach((nodes, i) => nodes.forEach((n) => n.classList.toggle('faint', !wheels.has(i))));
  }
}
