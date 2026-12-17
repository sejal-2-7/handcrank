/** The same numbers every time, so that a failure can be repeated. @param {number} seed */
export function random(seed) {
  let state = seed;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  return {
    next,
    /** @template T @param {T[]} list */
    pick: (list) => /** @type {T} */ (list[Math.floor(next() * list.length)]),
  };
}

/** Something nobody would think of asking for. @param {ReturnType<typeof random>} r */
export function randomWish({ next, pick }) {
  /** @type {Record<string, unknown>[]} */
  const moves = [];
  for (let i = 0, n = 1 + Math.floor(next() * 4); i < n; i++) {
    const way = pick(['any', 'any', 'same', 'opposite']);
    const kind = next();
    if (kind < 0.25 && !moves.some((m) => m.kind === 'lever')) {
      const speeds = next() < 0.75
        ? [{ name: 'slow', handle: pick([2, 3, 4]), turns: 1 }, { name: 'fast', handle: 1, turns: pick([1, 1.5, 2]) }]
        : [{ name: 'first', handle: 3, turns: 1 }, { name: 'second', handle: 2, turns: 1 }, { name: 'third', handle: 1, turns: 1 }];
      moves.push({ kind: 'lever', name: `Lever ${i}`, way, speeds });
    } else if (kind < 0.45) moves.push({ kind: 'step', name: `Step ${i}`, handle: pick([1, 2, 3, 5, 10]), stops: pick([4, 5, 6, 7, 8]), way });
    else moves.push({ kind: 'turn', name: `Turn ${i}`, handle: pick([1, 2, 3, 5, 7, 12, 24, 29.5, 0.5]), turns: 1, way });
  }
  return { title: 'By chance', moves, build: { tooth: pick([3, 3.5, 4]), axle: pick([4, 6, 8]), slack: pick([0.2, 0.5, 0.8]), paper: pick(['A4', 'Letter']) } };
}
