/** @typedef {import('../src/wish/wish.js').MoveWish} MoveWish */

/** @type {{ title: string, moves: MoveWish[] }[]} */
export const EXAMPLES = [
  {
    title: 'A shop window that moves',
    moves: [
      { kind: 'step', name: 'Picture wheel', handle: 2, stops: 6, way: 'any' },
      { kind: 'turn', name: 'Sun', handle: 5, turns: 1, way: 'same' },
      { kind: 'lever', name: 'Fan', way: 'any', speeds: [{ name: 'slow', handle: 2, turns: 1 }, { name: 'fast', handle: 1, turns: 2 }] },
    ],
  },
  {
    title: 'A fan with two speeds',
    moves: [{ kind: 'lever', name: 'Fan', way: 'any', speeds: [{ name: 'slow', handle: 3, turns: 1 }, { name: 'fast', handle: 1, turns: 1 }] }],
  },
  {
    title: 'Three speeds, like a small car',
    moves: [{ kind: 'lever', name: 'Wheel', way: 'any', speeds: [{ name: 'first', handle: 3, turns: 1 }, { name: 'second', handle: 2, turns: 1 }, { name: 'third', handle: 1, turns: 1 }] }],
  },
  {
    title: 'A clock with three hands',
    moves: [
      { kind: 'turn', name: 'Minutes', handle: 1, turns: 1, way: 'same' },
      { kind: 'turn', name: 'Hours', handle: 12, turns: 1, way: 'same' },
      { kind: 'turn', name: 'Day and night', handle: 24, turns: 1, way: 'same' },
    ],
  },
  {
    title: 'Days, weeks and moons',
    moves: [
      { kind: 'turn', name: 'Day', handle: 1, turns: 2, way: 'any' },
      { kind: 'step', name: 'Day of the week', handle: 0.5, stops: 7, way: 'any' },
      { kind: 'turn', name: 'Moon', handle: 29.530589, turns: 2, way: 'any' },
    ],
  },
];
