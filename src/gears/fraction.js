/** Exact fractions. A clock that is nearly right is wrong after a year. */

/** @typedef {{ up: bigint, down: bigint }} Fraction  always in lowest terms, with `down` above zero */

/** @param {bigint} up @param {bigint} down @returns {Fraction} */
export function fraction(up, down) {
  if (down === 0n) throw new Error('A fraction cannot have zero at the bottom.');
  let a = up < 0n ? -up : up;
  let b = down < 0n ? -down : down;
  const bottom = b;
  while (b) [a, b] = [b, a % b];
  const sign = down < 0n ? -1n : 1n;
  return { up: (sign * up) / a, down: bottom / a };
}

/** Turns a number such as 29.530589 into exactly that fraction. @param {number} n */
export function exactly(n) {
  const text = n.toFixed(9).replace(/0+$/, '');
  const [whole = '0', part = ''] = text.split('.');
  return fraction(BigInt(whole + part), 10n ** BigInt(part.length));
}

/** @param {Fraction} a @param {Fraction} b */
export const times = (a, b) => fraction(a.up * b.up, a.down * b.down);
/** @param {Fraction} a @param {Fraction} b */
export const over = (a, b) => fraction(a.up * b.down, a.down * b.up);
/** @param {Fraction} a @param {Fraction} b */
export const same = (a, b) => a.up === b.up && a.down === b.down;
/** @param {Fraction} a */
export const value = (a) => Number(a.up) / Number(a.down);
/** @param {Fraction} a */
export const size = (a) => (a.up < 0n ? fraction(-a.up, a.down) : a);
