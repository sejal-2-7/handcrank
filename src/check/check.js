/**
 * Builds the machine from the printed sheets alone, turns the handle, and
 * watches what moves.
 *
 * It does not know how the machine was worked out, what a gear is, or how many
 * teeth anything has. It knows shapes, where the holes are, and which piece
 * goes on which stick in which layer. Pieces push each other when they touch.
 * At the end, what moved is compared with what was asked for.
 */

import { body, clash, Push } from './contact.js';
import { readSheets } from './read.js';

/**
 * @typedef {import('./contact.js').Point} Point
 * @typedef {import('./contact.js').Body} Body
 * @typedef {import('./read.js').Piece} Piece
 * @typedef {import('../wish/wish.js').Wish} Wish
 *
 * @typedef {{ stick: string, layer: number, body: Body }} Part
 * @typedef {{ speed: number, busy: number }} Move  turns for one turn of the handle, and the share of the time it is really moving
 *
 * @typedef {object} Seen
 * @property {string} name   what moved
 * @property {string} [at]   the place of the lever
 * @property {number} speed  turns for one turn of the handle; below zero is against it
 * @property {number} busy
 * @property {number} off    how far from what was asked for, as a share
 *
 * @typedef {object} Report
 * @property {Seen[]} seen
 * @property {number} pages
 * @property {number} pieces
 * @property {number} touching  pairs that were pushed against each other
 * @property {number} apart     pairs that had to stay clear of each other, and did
 * @property {number} looser    how far the loosest pair can be wiggled, in mm at the teeth
 */

const TURN = 2 * Math.PI;
/** The furthest a part may be wiggled while it should sit still, as an angle. */
const LOOSE = 0.14;

/** @param {Uint8Array} pdf @param {Wish} wish @returns {Promise<Report>} */
export async function checkSheets(pdf, wish) {
  const { pieces, pages, paper } = await readSheets(pdf);
  checkPaper(pieces, paper);
  const board = readBoard(pieces);
  const { parts, hands, lever } = readParts(pieces, board);
  const states = lever ? lever.places : [undefined];
  /** @type {Seen[]} */
  const seen = [];
  /** @type {Map<string, Move>} what a pair of pieces did, so that nothing is turned twice */
  const pushed = new Map();
  let apart = 0;
  let looser = 0;

  for (const state of states) {
    const standing = state && lever ? parts.map((p) => (p.stick === lever.stick ? { ...p, body: { ...p.body, x: state.tip[0], y: state.tip[1] } } : p)) : parts;
    const moves = run(standing);
    for (const wanted of wish.moves) {
      const stick = hands.get(wanted.name);
      if (!stick) throw new Error(`There is no hand for "${wanted.name}".`);
      const move = moves.get(stick);
      if (!move) throw new Error(`"${wanted.name}" does not move${state ? ` with the lever at "${state.name}"` : ''}.`);
      if (wanted.kind !== 'lever' && state !== states[0]) continue;
      const goal = wanted.kind === 'lever' ? wanted.speeds.find((s) => s.name === state?.name) : wanted.kind === 'step' ? { handle: wanted.handle, turns: 1 / wanted.stops } : wanted;
      if (!goal) throw new Error(`The lever has no place for "${state?.name}".`);
      const off = Math.abs((Math.abs(move.speed) * goal.handle) / goal.turns - 1);
      const at = wanted.kind === 'lever' && state ? ` at "${state.name}"` : '';
      if (off > wish.within + 2e-5) throw new Error(`"${wanted.name}"${at} turns ${move.speed.toFixed(5)} times for one turn of the handle, and not ${(goal.turns / goal.handle).toFixed(5)}.`);
      if (wanted.way !== 'any' && move.speed > 0 !== (wanted.way === 'same')) throw new Error(`"${wanted.name}"${at} turns the wrong way.`);
      if (wanted.kind === 'step' ? move.busy > 0.5 : move.busy < 0.99) throw new Error(`"${wanted.name}"${at} should ${wanted.kind === 'step' ? 'wait in between, but it keeps moving' : 'keep moving, but it stops and goes'}.`);
      seen.push({ name: wanted.name, ...(at && state ? { at: state.name } : {}), ...move, off });
    }
  }
  if (lever) swingLever();
  return { seen, pages, pieces: parts.length + hands.size, touching: pushed.size, apart, looser };

  /** Lets the handle push everything it can reach. @param {Part[]} standing @returns {Map<string, Move>} */
  function run(standing) {
    /** @type {Map<string, Move>} */
    const moves = new Map([['H', { speed: 1, busy: 1 }]]);
    const waiting = ['H'];
    for (let stick = waiting.shift(); stick !== undefined; stick = waiting.shift()) {
      const own = /** @type {Move} */ (moves.get(stick));
      for (const a of standing) {
        if (a.stick !== stick) continue;
        for (const b of standing) {
          if (b.stick === stick || b.layer !== a.layer || !near(a.body, b.body)) continue;
          const back = moves.get(b.stick);
          const there = pushed.get(keyOf(b, a));
          // This is the piece that pushed us. Its push has been seen already.
          if (back && there && Math.abs(back.speed * there.speed - own.speed) < 1e-6) continue;
          if (back) throw new Error(`Pieces ${stick}${a.layer} and ${b.stick}${b.layer} are both being turned, and they are in each other's way.`);
          const key = keyOf(a, b);
          const move = pushed.get(key) ?? push(a, b);
          pushed.set(key, move);
          if (move.busy < 1 && own.busy < 1) throw new Error(`Piece ${b.stick}${b.layer} stops and goes twice over.`);
          moves.set(b.stick, { speed: own.speed * move.speed, busy: Math.min(own.busy, move.busy) });
          waiting.push(b.stick);
        }
      }
    }
    // Everything on its own layer, and every stick through all of them.
    for (const [i, a] of standing.entries()) {
      for (const b of standing.slice(i + 1)) {
        if (a.stick === b.stick) continue;
        if (a.layer === b.layer && !near(a.body, b.body)) apart++;
        for (const [wheel, stick] of [[a, b], [b, a]]) {
          if (!wheel || !stick || near(wheel.body, stick.body) && wheel.layer === stick.layer) continue;
          if (distance(wheel.body, stick.body) < wheel.body.reach + board.stick / 2 && !partners(wheel, stick.stick, standing)) {
            throw new Error(`Stick ${stick.stick} cannot get past piece ${wheel.stick}${wheel.layer}.`);
          }
        }
      }
    }
    return moves;
  }

  /** A star is cut out where the disc beside it turns, so its furthest points do not count. @param {Part} wheel @param {string} stick @param {Part[]} standing */
  function partners(wheel, stick, standing) {
    return standing.some((p) => p.stick === stick && p.layer === wheel.layer && (pushed.has(keyOf(p, wheel)) || pushed.has(keyOf(wheel, p))));
  }

  /** @param {Part} a @param {Part} b */
  function keyOf(a, b) {
    return `${a.stick}${a.layer}>${b.stick}${b.layer}@${a.body.x.toFixed(2)},${b.body.x.toFixed(2)}`;
  }

  /**
   * A star only goes in while its pin is out of the way, and nobody has told us where that is.
   * So if the pieces jam, they are put together again with the first one turned a quarter further.
   * @param {Part} a @param {Part} b @returns {Move}
   */
  function push(a, b) {
    for (let quarter = 0; ; quarter++) {
      try {
        return pushFrom(a, b, (quarter * TURN) / 4);
      } catch (error) {
        if (quarter === 3) throw error;
      }
    }
  }

  /** Turns one piece, and sees what the other one does. @param {Part} a @param {Part} b @param {number} from @returns {Move} */
  function pushFrom(a, b, from) {
    const what = `${a.stick}${a.layer} and ${b.stick}${b.layer}`;
    const test = new Push(a.body, b.body, from);
    if (test.followed === undefined) throw new Error(`Pieces ${what} do not fit beside each other.`);
    // Small enough that no tooth can jump past another.
    const corner = Math.max(a.body.reach, b.body.reach);
    const step = 0.9 / corner;
    const steps = Math.ceil(TURN / step);
    /** @param {number} turns @param {(moved: number, i: number) => void} [look] */
    const go = (turns, look) => {
      const from = test.turned;
      for (let i = 1; i <= turns * steps; i++) {
        const before = /** @type {number} */ (test.followed);
        if (!test.to(from + (i / steps) * TURN)) throw new Error(`Pieces ${what} jam after ${((test.turned / TURN) % 1).toFixed(2)} of a turn.`);
        look?.(/** @type {number} */ (test.followed) - before, i);
      }
    };
    // The first part of a turn only takes up the slack.
    go(1);
    const start = /** @type {number} */ (test.followed);
    let still = 0;
    let loosest = 0;
    go(1, (moved, i) => {
      if (Math.abs(moved) < 1e-9) still++;
      if (i % 24 === 0) loosest = Math.max(loosest, test.play());
    });
    const moved = /** @type {number} */ (test.followed) - start;
    if (Math.abs(moved) < 1e-6) throw new Error(`Pieces ${what} touch, but nothing moves.`);
    if (loosest > LOOSE) throw new Error(`Piece ${b.stick}${b.layer} is loose: it can be turned by ${((loosest * 360) / TURN).toFixed(1)} degrees on its own.`);
    looser = Math.max(looser, loosest * b.body.reach);
    const busy = 1 - still / steps;
    return { speed: moved / TURN, busy: busy > 0.99 ? 1 : busy };
  }

  /** Moves the lever from its first place to its last. */
  function swingLever() {
    if (!lever) return;
    const carried = parts.filter((p) => p.stick === lever.stick);
    const others = parts.filter((p) => p.stick !== lever.stick && p.stick !== 'H');
    const from = /** @type {Place} */ (lever.places[0]).angle;
    const to = /** @type {Place} */ (lever.places.at(-1)).angle;
    const steps = Math.ceil(Math.abs(to - from) / 0.01);
    for (let i = 0; i <= steps; i++) {
      const tip = lever.tip(from + ((to - from) * i) / steps);
      let touching = 0;
      for (const c of carried) {
        const moved = { ...c.body, x: tip[0], y: tip[1] };
        for (const o of others) {
          if (o.layer === c.layer && near(moved, o.body)) touching++;
          if (distance(moved, o.body) < o.body.reach + board.stick / 2) throw new Error(`Stick ${lever.stick} hits piece ${o.stick}${o.layer} when the lever moves.`);
          if (o.layer !== c.layer && distance(moved, o.body) < c.body.reach + board.stick / 2) throw new Error(`Piece ${c.stick}${c.layer} hits stick ${o.stick} when the lever moves.`);
        }
      }
      if (touching > 1) throw new Error('The lever joins two speeds at the same time, so everything jams.');
    }
  }
}

/** @param {Body} a @param {Body} b */
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** @param {Body} a @param {Body} b */
const near = (a, b) => distance(a, b) < a.reach + b.reach;

/** The middle of a round hole. @param {Point[]} hole @returns {Point} */
const middle = (hole) => [hole.reduce((s, p) => s + p[0], 0) / hole.length, hole.reduce((s, p) => s + p[1], 0) / hole.length];

/** Everything is on the paper, at its true size, and nothing is drawn over anything else. @param {Piece[]} pieces @param {{ width: number, height: number }} paper */
function checkPaper(pieces, paper) {
  const test = pieces.find((p) => p.kind === 'Test')?.lines[0];
  if (!test || Math.abs(Math.max(...test.map((p) => p[0])) - Math.min(...test.map((p) => p[0])) - 50) > 0.01) throw new Error('The square to measure is not 50 mm wide.');
  const cut = pieces.filter((p) => ['Gear', 'Star', 'Holder', 'Disc', 'Ring', 'Arm', 'Hand', 'Crank'].includes(p.kind));
  const placed = cut.map((piece) => {
    const line = piece.lines[0] ?? [];
    const [x, y] = middle(line);
    const spot = body(x, y, [line.map(([px, py]) => [px - x, py - y])]);
    for (const [px, py] of line) {
      if (px < 4 || py < 4 || px > paper.width - 4 || py > paper.height - 4) throw new Error(`Piece ${piece.texts[0]} runs off the edge of sheet ${piece.page + 1}.`);
    }
    return { piece, spot };
  });
  for (const [i, a] of placed.entries()) {
    for (const b of placed.slice(i + 1)) {
      if (a.piece.page === b.piece.page && clash(a.spot, 0, b.spot, 0)) throw new Error(`Pieces ${a.piece.texts[0]} and ${b.piece.texts[0]} are drawn over each other on sheet ${a.piece.page + 1}.`);
    }
  }
}

/** Puts the parts of the board together. @param {Piece[]} pieces */
function readBoard(pieces) {
  const edges = pieces.filter((p) => p.kind === 'Edge');
  const width = Math.max(...(edges[0]?.lines[0] ?? []).map((p) => p[0])) - Math.min(...(edges[0]?.lines[0] ?? []).map((p) => p[0]));
  const height = Math.max(...(edges[0]?.lines[0] ?? []).map((p) => p[1])) - Math.min(...(edges[0]?.lines[0] ?? []).map((p) => p[1]));
  /** Which piece of the board each sheet shows. */
  const tiles = edges.map((e) => {
    if (!e.window) throw new Error('A sheet of the board has no edge to cut along.');
    const [left, top, right, bottom] = e.window;
    return { page: e.page, left: left - e.from[0], top: top - e.from[1], right: right - e.from[0], bottom: bottom - e.from[1] };
  });
  const holds = (/** @type {Point} */ p, /** @type {number} */ room) => tiles.filter((t) => p[0] >= t.left - room && p[0] <= t.right + room && p[1] >= t.top - room && p[1] <= t.bottom + room);
  for (let x = 0.5; x < width; x += 4) for (let y = 0.5; y < height; y += 4) {
    const on = holds([x, y], 0).length;
    if (on !== 1) throw new Error(on ? 'A part of the board is on two sheets, so taped together it would be too long.' : 'The sheets do not cover the whole board.');
  }

  /** @param {string} kind */
  const marks = (kind) => {
    /** @type {Map<string, Point[]>} */
    const found = new Map();
    for (const p of pieces) {
      if (p.kind !== kind) continue;
      const line = (p.lines[0] ?? []).map(([x, y]) => /** @type {Point} */ ([x - p.from[0], y - p.from[1]]));
      const [x, y] = middle(line);
      if (!holds([x, y], 0).some((t) => t.page === p.page)) continue;
      const key = p.texts[0]?.trim() || `unnamed ${x.toFixed(1)} ${y.toFixed(1)}`;
      const before = found.get(key);
      if (before && Math.hypot(middle(before)[0] - x, middle(before)[1] - y) > 0.01) throw new Error(`The board has two holes called "${key}".`);
      if (x < 0 || y < 0 || x > width || y > height) throw new Error(`Hole ${key} is not on the board.`);
      found.set(key, line);
    }
    return found;
  };
  const holes = marks('Hole');
  const slot = [...marks('Slot').values()][0] ?? [];
  const first = [...holes.values()][0] ?? [];
  const stick = 2 * Math.hypot((first[0]?.[0] ?? 0) - middle(first)[0], (first[0]?.[1] ?? 0) - middle(first)[1]);
  return { holes, slot, pegs: marks('Peg'), stick };
}

/**
 * @typedef {{ name: string, angle: number, tip: Point }} Place
 * @typedef {{ stick: string, places: Place[], tip: (angle: number) => Point }} Lever
 */

/** @param {Piece[]} pieces @param {ReturnType<typeof readBoard>} board */
function readParts(pieces, board) {
  /** @type {Map<string, Point[][]>} everything that turns together in one layer, seen from the stick */
  const shapes = new Map();
  /** @type {Map<string, string>} */
  const hands = new Map();
  const put = (/** @type {string} */ label, /** @type {Point[]} */ outline, fresh = true) => {
    if (fresh && shapes.has(label)) throw new Error(`Two pieces are both called ${label}.`);
    shapes.set(label, [...(shapes.get(label) ?? []), outline]);
  };
  /** @type {Point[][] | undefined} */
  let arm;
  for (const { kind, lines, texts } of pieces) {
    const label = texts[0] ?? '';
    const [outline = [], hole = [], second] = lines;
    const [x, y] = middle(hole);
    const own = (/** @type {Point[]} */ line) => line.map(([px, py]) => /** @type {Point} */ ([px - x, py - y]));
    if (['Gear', 'Star', 'Holder', 'Disc', 'Ring'].includes(kind)) put(label, own(outline));
    if (kind === 'Hand') hands.set(texts[1] ?? '', label);
    if (kind === 'Arm' && lines.length === 4) arm = lines.slice(1).map(own);
    // The pin goes down from the disc into the layer of the holder.
    if (kind === 'Disc' && second) {
      const [, stick = '', layer = ''] = /^([A-Z])(\d+)$/.exec(label) ?? [];
      shapes.set(`${stick}${Number(layer) - 1}+`, [own(second)]);
    }
  }
  for (const [key, pin] of shapes) {
    if (!key.endsWith('+')) continue;
    shapes.delete(key);
    put(key.slice(0, -1), /** @type {Point[]} */ (pin[0]), false);
  }

  /** @type {Lever | undefined} */
  let lever;
  const sticks = new Set([...shapes.keys()].map((k) => k.slice(0, 1)));
  const loose = [...sticks].filter((s) => !board.holes.has(s));
  if (loose.length > 1 || (loose.length === 1 && !arm)) throw new Error(`The board has no hole for stick ${loose.join(' or ')}.`);
  if (arm && loose[0] !== undefined) {
    const pivot = middle(board.holes.get('H') ?? []);
    const carry = middle(arm[1] ?? []);
    const peg = middle(arm[2] ?? []);
    const tip = (/** @type {number} */ angle) => /** @type {Point} */ ([pivot[0] + Math.hypot(...carry) * Math.cos(angle), pivot[1] + Math.hypot(...carry) * Math.sin(angle)]);
    const turn = Math.atan2(carry[1], carry[0]) - Math.atan2(peg[1], peg[0]);
    const places = [...board.pegs].flatMap(([name, hole]) => {
      const [x, y] = middle(hole);
      if (Math.abs(Math.hypot(x - pivot[0], y - pivot[1]) - Math.hypot(...peg)) > 0.05) throw new Error(`The lever does not reach the hole "${name}".`);
      const angle = Math.atan2(y - pivot[1], x - pivot[0]) + turn;
      return name.startsWith('unnamed') ? [] : [{ name, angle, tip: tip(angle) }];
    });
    // The slot goes one way round. Follow it, so that the places are in order.
    const open = (/** @type {number} */ a, /** @type {number} */ b) => Array.from({ length: 60 }, (_, i) => tip(a + ((b - a) * i) / 59)).every((p) => inside(p, board.slot));
    const first = /** @type {Place} */ (places[0]);
    for (const p of places) {
      const ways = [p.angle, p.angle + TURN, p.angle - TURN].filter((a) => open(first.angle, a));
      if (ways[0] === undefined) throw new Error(`The slot does not reach the place "${p.name}".`);
      p.angle = ways[0];
    }
    places.sort((a, b) => a.angle - b.angle);
    lever = { stick: loose[0], places, tip };
  }

  const layers = Math.max(...[...shapes.keys()].map((k) => Number(k.slice(1))));
  const parts = [...shapes].map(([label, outlines]) => {
    const stick = label.slice(0, 1);
    const [x, y] = stick === lever?.stick ? /** @type {Place} */ (lever.places[0]).tip : middle(/** @type {Point[]} */ (board.holes.get(stick)));
    return { stick, layer: Number(label.slice(1)), body: body(x, y, outlines) };
  });
  for (const stick of sticks) {
    for (let layer = 1; layer <= layers; layer++) if (!shapes.has(`${stick}${layer}`)) throw new Error(`Stick ${stick} has nothing in layer ${layer}, so the rest can slide.`);
  }
  return { parts, hands, lever };
}

/** @param {Point} p @param {Point[]} line */
function inside([x, y], line) {
  let odd = false;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [ax, ay] = /** @type {Point} */ (line[i]);
    const [bx, by] = /** @type {Point} */ (line[j]);
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}
