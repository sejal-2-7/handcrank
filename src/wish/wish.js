/**
 * What someone asks for. No gears, no teeth, no ratios: only what should move
 * when the handle is turned.
 */

import { STOPS } from '../shape/stopgo.js';

/**
 * @typedef {'same' | 'opposite' | 'any'} Way  which way round, compared with the handle
 *
 * @typedef {{ kind: 'turn', name: string, handle: number, turns: number, way: Way }} TurnWish
 *   when the handle goes round `handle` times, this goes round `turns` times
 * @typedef {{ kind: 'step', name: string, handle: number, stops: number, way: Way }} StepWish
 *   every `handle` turns, this jumps on by one of its `stops`, and waits in between
 * @typedef {{ name: string, handle: number, turns: number }} Speed
 * @typedef {{ kind: 'lever', name: string, speeds: Speed[], way: Way }} LeverWish
 *   a lever chooses which of the speeds is used
 * @typedef {TurnWish | StepWish | LeverWish} MoveWish
 *
 * @typedef {object} Build
 * @property {number} tooth   size of the teeth, in mm (the width of a gear shared over its teeth)
 * @property {number} card    thickness of the cardboard, in mm
 * @property {number} axle    thickness of the sticks used as axles, in mm
 * @property {number} slack   how much thinner each tooth is cut, in mm
 * @property {'A4' | 'Letter'} paper
 *
 * @typedef {object} Wish
 * @property {string} title
 * @property {number} within  how wrong a speed may be when it cannot be exact: 0.001 is one in a thousand
 * @property {MoveWish[]} moves
 * @property {Build} build
 */

/** @type {Build} */
export const USUAL = { tooth: 3.5, card: 3, axle: 6, slack: 0.5, paper: 'A4' };

/** Sizes of paper in millimetres. */
export const PAPER = { A4: { width: 210, height: 297 }, Letter: { width: 215.9, height: 279.4 } };
/** Printers cannot reach the edge. */
export const EDGE = 8;

/** The size of the part of the board that fits on one sheet. @param {{ width: number, height: number }} paper */
export const tileSize = (paper) => ({ width: paper.width - 2 * EDGE - 10, height: paper.height - 2 * EDGE - 18 });

/** The most teeth that fit on one sheet. @param {Build} build */
export const mostTeeth = (build) => Math.floor((PAPER[build.paper].width - 2 * EDGE) / build.tooth - 2);

export const LIMITS = { moves: 6, speeds: 3, name: 24, title: 48 };

/** Something about the wish that a person has to change. */
export class WishError extends Error {}

/**
 * Checks a wish from a file or from the page, and fills in what was left out.
 * @param {unknown} given
 * @returns {Wish}
 */
export function readWish(given) {
  const wish = record(given, 'The wish');
  const moves = list(wish.moves, 'moves').map(readMove);
  if (moves.length === 0) throw new WishError('Nothing is asked to move yet. Add something.');
  if (moves.length > LIMITS.moves) throw new WishError(`One machine can move ${LIMITS.moves} things at most.`);
  if (moves.filter((m) => m.kind === 'lever').length > 1) throw new WishError('One machine can have only one lever for now.');
  const names = moves.map((m) => m.name.toLowerCase());
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice !== undefined) throw new WishError(`Two things are both called "${twice}". Give one another name.`);
  const build = record(wish.build ?? {}, 'build');
  return {
    title: label(wish.title ?? 'My machine', 'The title', LIMITS.title),
    within: number(wish.within ?? 0.001, 'How close', 0, 0.1),
    moves,
    build: {
      tooth: number(build.tooth ?? USUAL.tooth, 'The tooth size', 2, 8),
      card: number(build.card ?? USUAL.card, 'The thickness of the cardboard', 1, 10),
      axle: number(build.axle ?? USUAL.axle, 'The thickness of the sticks', 2, 10),
      slack: number(build.slack ?? USUAL.slack, 'The slack', 0, 1.5),
      paper: oneOf(build.paper ?? USUAL.paper, 'The paper', ['A4', 'Letter']),
    },
  };
}

/** @param {unknown} given @returns {MoveWish} */
function readMove(given) {
  const move = record(given, 'A move');
  const kind = oneOf(move.kind, 'The kind of move', ['turn', 'step', 'lever']);
  const name = label(move.name, 'The name', LIMITS.name);
  const way = oneOf(move.way ?? 'any', `The direction of ${name}`, ['same', 'opposite', 'any']);
  if (kind === 'turn') return { kind, name, ...speed(move, name), way };
  if (kind === 'step') {
    const stops = number(move.stops, `The number of stops of ${name}`, STOPS.fewest, STOPS.most);
    if (!Number.isInteger(stops)) throw new WishError(`${name} needs a whole number of stops.`);
    return { kind, name, handle: number(move.handle, `The handle turns for ${name}`, 0.01, 1e6), stops, way };
  }
  const speeds = list(move.speeds, `speeds of ${name}`).map((s) => {
    const one = record(s, `A speed of ${name}`);
    const called = label(one.name, `The name of a speed of ${name}`, LIMITS.name);
    return { name: called, ...speed(one, called) };
  });
  if (speeds.length < 2 || speeds.length > LIMITS.speeds) throw new WishError(`The lever of ${name} needs 2 or ${LIMITS.speeds} speeds.`);
  if (new Set(speeds.map((s) => s.turns / s.handle)).size < speeds.length) throw new WishError(`Two speeds of ${name} are the same.`);
  if (new Set(speeds.map((s) => s.name.toLowerCase())).size < speeds.length) throw new WishError(`Two speeds of ${name} have the same name.`);
  return { kind, name, speeds, way };
}

/** @param {Record<string, unknown>} from @param {string} name */
const speed = (from, name) => ({
  handle: number(from.handle, `The handle turns for ${name}`, 0.01, 1e6),
  turns: number(from.turns, `The turns of ${name}`, 0.01, 1e6),
});

/** @param {unknown} v @param {string} what @returns {Record<string, unknown>} */
function record(v, what) {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new WishError(`${what} is not written as it should be.`);
  return /** @type {Record<string, unknown>} */ (v);
}

/** @param {unknown} v @param {string} what @returns {unknown[]} */
function list(v, what) {
  if (!Array.isArray(v)) throw new WishError(`There is no list of ${what}.`);
  return v;
}

/** @param {unknown} v @param {string} what @param {number} least @param {number} most */
function number(v, what, least, most) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < least || v > most) throw new WishError(`${what} should be a number from ${least} to ${most.toLocaleString('en')}.`);
  return v;
}

/** Plain letters only, because the names are printed. @param {unknown} v @param {string} what @param {number} most */
function label(v, what, most) {
  if (typeof v !== 'string' || v.trim() === '') throw new WishError(`${what} is missing.`);
  const text = v.trim().replace(/\s+/g, ' ');
  if (text.length > most) throw new WishError(`${what} is too long. Use ${most} letters at most.`);
  if (/[^ -~]/.test(text)) throw new WishError(`${what} has letters that cannot be printed yet.`);
  return text;
}

/** @template {string} T @param {unknown} v @param {string} what @param {T[]} of @returns {T} */
function oneOf(v, what, of) {
  const found = of.find((o) => o === v);
  if (found === undefined) throw new WishError(`${what} should be one of: ${of.join(', ')}.`);
  return found;
}
