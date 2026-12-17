/** Says in plain words what a machine does, and why it does it. */

/**
 * @typedef {import('../plan/machine.js').Machine} Machine
 * @typedef {import('../plan/machine.js').Wheel} Wheel
 * @typedef {import('../wish/wish.js').MoveWish} MoveWish
 */

/** @param {number} n @param {string} one */
export const count = (n, one) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : one.endsWith('x') ? 'es' : 's'}`;

/** A number without a long tail. @param {number} n */
export function plain(n) {
  const near = Math.round(n);
  if (near > 0 && Math.abs(n / near - 1) < 1e-9) return near.toLocaleString('en');
  return n.toLocaleString('en', { maximumSignificantDigits: 5 });
}

/** @param {number} turns @param {string} of */
const turnsOf = (turns, of) => `${plain(turns)} ${Math.abs(turns - 1) < 1e-9 ? 'turn' : 'turns'} of ${of}`;

/** What was asked for, in one sentence. @param {MoveWish} m */
export function tellWish(m) {
  const way = m.way === 'any' ? '' : m.way === 'same' ? ', the same way round' : ', the other way round';
  if (m.kind === 'turn') return `${m.name}: ${turnsOf(m.handle, 'the handle')} ${m.handle === 1 ? 'gives' : 'give'} ${plain(m.turns)} ${m.turns === 1 ? 'turn' : 'turns'}${way}.`;
  if (m.kind === 'step') return `${m.name}: moves on by 1/${m.stops} of a turn for every ${m.handle === 1 ? 'turn' : `${plain(m.handle)} turns`} of the handle, and waits in between${way}.`;
  return `${m.name}: a lever chooses ${m.speeds.map((s) => `${s.name} (${turnsOf(s.handle, 'the handle')} for ${plain(s.turns)})`).join(' or ')}${way}.`;
}

/** @param {Machine} machine @param {number} wheel */
export function wheelName({ axles, wheels }, wheel) {
  const w = /** @type {Wheel} */ (wheels[wheel]);
  const label = `${axles[w.axle]?.name}${w.layer + 1}`;
  return w.kind === 'gear' ? `gear ${label} (${w.teeth} teeth)` : w.kind === 'star' ? `star ${label}` : `disc ${label}`;
}

/**
 * The joins between the handle and an axle, in the order the push travels.
 * @param {Machine} machine @param {number} axle @param {number} [place] of the lever
 */
export function pathTo(machine, axle, place = 0) {
  const { joins, wheels, lever } = machine;
  /** @type {import('../plan/machine.js').Join[]} */
  const path = [];
  const usable = lever
    ? [...joins.filter((j) => !lever.places.some((p, i) => i !== place && j.driver === p.wheel + 1)), { driver: lever.swing, driven: lever.places[place]?.wheel ?? 0 }]
    : joins;
  for (let at = axle; at !== 0 && path.length <= joins.length; ) {
    const join = usable.find((j) => wheels[j.driven]?.axle === at);
    if (!join) break;
    path.unshift(join);
    at = /** @type {Wheel} */ (wheels[join.driver]).axle;
  }
  return path;
}

/** Why one of the things moves as it does. @param {Machine} machine @param {number} index @param {number} [place] @returns {string[]} */
export function tellWhy(machine, index, place = 0) {
  const { wheels, outs, axles } = machine;
  const path = pathTo(machine, outs[index] ?? 0, place);
  /** @type {string[]} */
  const lines = [];
  let slower = 1;
  path.forEach((join, i) => {
    const a = /** @type {Wheel} */ (wheels[join.driver]);
    const b = /** @type {Wheel} */ (wheels[join.driven]);
    const same = i > 0 && path[i - 1]?.driven === join.driver;
    const start = i === 0 ? `You turn ${wheelName(machine, join.driver)}. It` : same ? 'The same gear' : `On the same stick, ${wheelName(machine, join.driver)} turns too. It`;
    if (a.go) {
      lines.push(`${start} has a pin. Once in each turn the pin slips into a slot of ${wheelName(machine, join.driven)} and carries it 1/${a.go.steps} of the way round. The rest of the time the star is held still.`);
      return;
    }
    const ratio = b.teeth / a.teeth;
    slower *= ratio;
    const effect = Math.abs(ratio - 1) < 1e-9
      ? 'They have the same number of teeth, so both go round equally often'
      : ratio > 1
        ? `It has to go round ${plain(ratio)} times before the bigger one has gone round once`
        : `The smaller one goes round ${plain(1 / ratio)} times for each turn of the bigger one`;
    lines.push(`${start} pushes ${wheelName(machine, join.driven)}. ${effect}.`);
  });
  const pairs = path.filter((j) => !wheels[j.driver]?.go).length;
  const name = axles[outs[index] ?? 0]?.name;
  const end = path.some((j) => wheels[j.driver]?.go) ? 'the disc' : `stick ${name}`;
  if (pairs > 1) lines.push(`Together: ${slower >= 1 ? `${turnsOf(slower, 'the handle')} for one turn of ${end}` : `${turnsOf(1 / slower, end)} for one turn of the handle`}.`);
  const flips = path.length;
  if (flips > 0) lines.push(`Two wheels that touch turn opposite ways. That happens ${flips === 1 ? 'once' : flips === 2 ? 'twice' : `${flips} times`} here, so it ends up going ${flips % 2 ? 'the other way from' : 'the same way as'} the handle.`);
  return lines;
}

/** What it takes to build it. @param {Machine} machine @param {number} sheets */
export function tellSize({ board, axles, wheels, layers, wish }, sheets) {
  const gears = wheels.filter((w) => w.kind === 'gear').length;
  const others = wheels.length - gears;
  return `${count(gears, 'gear')}${others ? ` and ${count(others / 2, 'stop-and-go pair')}` : ''} on ${count(axles.length, 'stick')}, ${Math.round(board.width / 10)} by ${Math.round(board.height / 10)} cm, ${Math.round((layers + 2) * wish.build.card)} mm thick, ${count(sheets, 'sheet')} to print`;
}

/** The speed an axle really has, in turns for one turn of the handle, from the teeth alone. Below zero is against the handle. @param {Machine} machine @param {number} axle @param {number} [place] */
export function speedOf(machine, axle, place = 0) {
  return pathTo(machine, axle, place).reduce((speed, { driver, driven }) => {
    const a = /** @type {Wheel} */ (machine.wheels[driver]);
    const b = /** @type {Wheel} */ (machine.wheels[driven]);
    return a.go ? -speed / a.go.steps : (-speed * a.teeth) / b.teeth;
  }, 1);
}
