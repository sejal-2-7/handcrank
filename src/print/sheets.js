/**
 * Lays a machine out on paper: a first page, how to build it, the two boards
 * over as many sheets as they need, and every piece at its true size.
 */

import { EDGE, PAPER, tileSize } from '../wish/wish.js';
import { circle } from '../shape/stopgo.js';
import { cutParts, pegAt, slotOutline, spun } from '../shape/parts.js';
import { Motion } from '../motion/motion.js';
import { gearOutline } from '../shape/gear.js';
import { holderOutline, starOutline } from '../shape/stopgo.js';
import { count, tellSize, tellWhy, tellWish } from '../view/tell.js';
import { Page, writePdf } from './pdf.js';

/**
 * @typedef {import('../shape/parts.js').Part} Part
 * @typedef {import('../shape/gear.js').Point} Point
 * @typedef {import('../plan/machine.js').Machine} Machine
 */

const CUT = { line: '#111111', thick: 0.25 };
const FAINT = { line: '#9a9a9a', thick: 0.15 };
/** Space for scissors. */
const BETWEEN = 4;

/** @param {Machine} machine */
export async function printMachine(machine) {
  return writePdf(drawPages(machine), { title: machine.wish.title });
}

/** @param {Machine} machine @returns {Page[]} */
export function drawPages(machine) {
  const paper = PAPER[machine.wish.build.paper];
  const pieces = piecePages(machine, paper);
  const boards = boardPages(machine, paper);
  const words = building(machine, paper);
  const total = 1 + words.length + boards.length + pieces.length;
  const pages = [cover(machine, paper, total), ...words, ...boards, ...pieces];
  pages.forEach((page, i) => page.text(`${machine.wish.title}, sheet ${i + 1} of ${total}`, EDGE, paper.height - 4, { size: 7, ink: '#777777' }));
  return pages;
}

/** @param {Machine} machine @param {{ width: number, height: number }} paper @param {number} total */
function cover(machine, paper, total) {
  const page = new Page(paper);
  const left = 18;
  const width = paper.width - 2 * left;
  page.text(machine.wish.title, left, 28, { size: 22, bold: true });
  let y = page.paragraph(`${tellSize(machine, total)}.`, left, 37, width, { size: 10 }) + 2;
  for (const move of machine.wish.moves) y = page.paragraph(tellWish(move), left, y, width, { size: 11 }) + 1;
  drawing(page, machine, left, y + 2, width, Math.min(130, paper.height - y - 95));
  y += Math.min(130, paper.height - y - 95) + 12;
  page.text('Measure this before you cut anything', left, y, { size: 12, bold: true });
  page.piece('Test', () => page.shape([[left, y + 4], [left + 50, y + 4], [left + 50, y + 54], [left, y + 54]], CUT));
  page.paragraph('Each side must be exactly 50 mm. If it is not, print again at 100 percent, with "fit to page" turned off. Gears that are even a little too small will not meet.', left + 58, y + 10, width - 58);
  return page;
}

/** The whole machine from the front, made to fit. @param {Page} page @param {Machine} machine @param {number} x @param {number} y @param {number} width @param {number} height */
function drawing(page, machine, x, y, width, height) {
  const { board, wheels, wish, axles } = machine;
  const scale = Math.min(width / board.width, height / board.height);
  const left = x + (width - board.width * scale) / 2;
  const fit = (/** @type {Point[]} */ points) => points.map(([px, py]) => /** @type {Point} */ ([left + px * scale, y + py * scale]));
  page.shape(fit([[0, 0], [board.width, 0], [board.width, board.height], [0, board.height]]), { line: '#444444', thick: 0.3 });
  const motion = new Motion(machine);
  const greys = ['#d0d0d0', '#dcdcdc', '#e6e6e6', '#efefef', '#f7f7f7', '#ffffff'];
  for (const i of wheels.map((_, n) => n).sort((a, b) => (wheels[a]?.layer ?? 0) - (wheels[b]?.layer ?? 0))) {
    const w = /** @type {import('../plan/machine.js').Wheel} */ (wheels[i]);
    const at = motion.spot(w.axle);
    const outline = w.kind === 'gear' ? gearOutline(w.teeth, wish.build.tooth, 0) : w.go && w.kind === 'star' ? starOutline(w.go) : w.go ? holderOutline(w.go) : [];
    page.shape(fit(spun(outline, motion.angle(i)).map(([px, py]) => [px + at.x, py + at.y])), { line: '#333333', thick: 0.12, fill: greys[w.layer] ?? '#ffffff' });
  }
  axles.forEach((a, i) => {
    const at = motion.spot(i);
    page.text(a.name, left + at.x * scale, y + at.y * scale + 1.4, { size: 9, bold: true, middle: true });
  });
}

/** @param {Machine} machine @param {{ width: number, height: number }} paper @returns {Page[]} */
function building(machine, paper) {
  let page = new Page(paper);
  const pages = [page];
  const { axles, wish, layers, outs, lever } = machine;
  const { card, axle } = wish.build;
  const left = 18;
  const width = paper.width - 2 * left;
  page.text('How to build it', left, 26, { size: 16, bold: true });
  let y = 35;
  let step = 1;
  const say = (/** @type {string} */ text) => {
    page.text(String(step++), left, y, { size: 10, bold: true });
    y = page.paragraph(text, left + 7, y, width - 7) + 1.2;
  };
  const inside = layers * card;
  const boards = inside + 2 * card;
  say(`Glue the sheets with pieces onto cardboard that is ${card} mm thick, let them dry flat, and cut along the black lines. Make the holes for a stick of ${axle} mm. Cut two boards: one for the back, one for the front.`);
  say(`Cut ${count(axles.length, 'stick')}: ${Math.ceil(boards + 4)} mm long, but ${Math.ceil(boards + 18)} mm for ${[...new Set(outs)].map((o) => axles[o]?.name).join(', ')} and ${Math.ceil(boards + 40)} mm for H, the handle.${lever ? ` Stick ${axles[lever.swing]?.name} rides on the lever and needs ${Math.ceil(boards + 2 * card + 6)} mm.` : ''}`);
  say('Every piece has a letter and a number. The letter is the stick it belongs to. The number is the layer, and 1 is at the back. Put the pieces on each stick in that order. Glue the gears to the stick, so that they cannot slip. The rings only fill the empty layers.');
  say('Put all the sticks into the back board together, so that the gears of each layer lie side by side, then close it with the front board. The sticks must turn freely in both boards.');
  if (lever) {
    const peg = `a ${Math.ceil(3 * card + 6)} mm bit of stick`;
    say(`The lever is two arms, one behind the back board and one in front of the front board. Both turn loosely around H, and both hold stick ${axles[lever.swing]?.name}, which moves in the slot. Push ${peg} through the lever into the hole of the speed you want. In a hole with no name, nothing is driven.`);
    say('If the teeth do not meet when you move the lever, turn the handle a little.');
  }
  if (machine.wheels.some((w) => w.kind === 'disc')) say(`The round disc goes on top of its holder, glued the way the thin line shows. Glue a ${Math.ceil(2 * card)} mm bit of stick into its small hole, so that it sticks out on the side of the holder. That is the pin. When you put the sticks in, turn the pin away from the star, so that the star sits against the holder.`);
  say('Last, push the hands onto their sticks at the front, and the handle onto H.');
  y += 3;
  page.text('Why it works', left, y, { size: 16, bold: true });
  y += 8;
  for (const [i, move] of wish.moves.entries()) {
    const places = move.kind === 'lever' && lever ? lever.places.map((p, n) => ({ title: `${move.name}, ${p.name}`, n })) : [{ title: move.name, n: 0 }];
    for (const { title, n } of places) {
      const text = tellWhy(machine, i, n).join(' ');
      if (y > paper.height - 42) {
        page = new Page(paper);
        pages.push(page);
        y = 26;
      }
      page.piece('Why', () => {
        page.text(title, left, y, { size: 9, bold: true });
        y = page.paragraph(text, left, y + 4.5, width, { size: 8.5 }) + 2;
      });
    }
  }
  return pages;
}

/** @param {Machine} machine @param {{ width: number, height: number }} paper @returns {Page[]} */
function boardPages(machine, paper) {
  const { board, axles, lever, wish, outs } = machine;
  const tile = tileSize(paper);
  const columns = Math.ceil(board.width / tile.width);
  const rows = Math.ceil(board.height / tile.height);
  const pages = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const page = new Page(paper);
      const left = EDGE + 5;
      const top = EDGE + 11;
      const place = columns * rows === 1 ? '' : ` Part ${column + 1} across, ${row + 1} down: cut on the grey line, and tape the parts together.`;
      page.text(`The board. Print it twice, for the back and for the front.${place}`, left, EDGE + 6, { size: 8.5, bold: true });
      page.shape([[left, top], [left + tile.width, top], [left + tile.width, top + tile.height], [left, top + tile.height]], FAINT);
      page.at(left - column * tile.width, top - row * tile.height, () => drawBoard(page), [left, top, tile.width, tile.height]);
      pages.push(page);
    }
  }
  return pages;

  /** @param {Page} page */
  function drawBoard(page) {
    page.piece('Edge', () => page.shape([[0, 0], [board.width, 0], [board.width, board.height], [0, board.height]], CUT));
    axles.forEach((a, i) => {
      if (lever && i === lever.swing) return;
      page.piece('Hole', () => {
        page.shape(circle(wish.build.axle / 2 + 0.2, a.x, a.y, 32), CUT);
        page.text(a.name, a.x + 5, a.y - 4, { size: 13, bold: true });
      });
      const name = wish.moves[outs.indexOf(i)]?.name;
      if (name) page.text(name, a.x + 10, a.y - 4, { size: 8 });
    });
    if (!lever) return;
    page.piece('Slot', () => page.shape(slotOutline(machine), CUT));
    const pivot = axles[lever.pivot] ?? { x: 0, y: 0 };
    const r = pegAt(lever.arm);
    const marks = [...lever.places.map((p) => ({ angle: p.angle, name: p.name })), ...lever.rests.map((angle) => ({ angle, name: '' }))];
    for (const { angle, name } of marks) {
      const x = pivot.x + r * Math.cos(angle);
      const y = pivot.y + r * Math.sin(angle);
      page.piece('Peg', () => {
        page.shape(circle(wish.build.axle / 2 + 0.2, x, y, 32), { ...CUT, dash: true });
        page.text(name || ' ', x, y + 6, { size: 7, middle: true });
      });
    }
    page.text('Dashed holes: only in the front board', 4, board.height - 3, { size: 7 });
  }
}

/** Fits the pieces on as few sheets as a simple rule can: tall ones first, in rows. @param {Machine} machine @param {{ width: number, height: number }} paper @returns {Page[]} */
function piecePages(machine, paper) {
  const boxed = cutParts(machine).map((part) => {
    const xs = part.outline.map((p) => p[0]);
    const ys = part.outline.map((p) => p[1]);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    return { part, left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
  }).sort((a, b) => b.height - a.height || b.width - a.width);
  /** @type {{ page: Page, rows: { y: number, height: number, x: number }[], bottom: number }[]} */
  const sheets = [];
  for (const box of boxed) {
    const right = paper.width - EDGE;
    let spot;
    for (const sheet of sheets) {
      const row = sheet.rows.find((r) => r.height >= box.height && r.x + box.width <= right);
      if (row) spot = { page: sheet.page, row };
      else if (sheet.bottom + box.height <= paper.height - EDGE - 2) {
        const fresh = { y: sheet.bottom, height: box.height, x: EDGE };
        sheet.rows.push(fresh);
        sheet.bottom += box.height + BETWEEN;
        spot = { page: sheet.page, row: fresh };
      }
      if (spot) break;
    }
    if (!spot) {
      const row = { y: EDGE, height: box.height, x: EDGE };
      const sheet = { page: new Page(paper), rows: [row], bottom: EDGE + box.height + BETWEEN };
      sheets.push(sheet);
      spot = { page: sheet.page, row };
    }
    const { page, row } = spot;
    page.at(row.x - box.left, row.y - box.top, () => drawPart(page, box.part));
    row.x += box.width + BETWEEN;
  }
  return sheets.map((s) => s.page);
}

/** @param {Page} page @param {Part} part */
function drawPart(page, { kind, label, note, outline, holes, guide }) {
  page.piece(kind, () => {
    page.shape(outline, CUT);
    for (const hole of holes) page.shape(hole, CUT);
    if (kind === 'Arm' || kind === 'Crank') page.text(label, 6, -5, { size: 7, bold: true });
    else if (kind === 'Ring') page.text(label, 0, 6, { size: 5.5, bold: true, middle: true });
    else if (kind === 'Hand') {
      page.text(label, -5.6, 1.1, { size: 7, bold: true, middle: true });
      page.text(note, 4, 0.8, { size: 5 });
    }
    else page.text(label, 0, -6, { size: 12, bold: true, middle: true });
  });
  if (guide) page.shape(guide, { ...FAINT, dash: true });
  if (note && kind !== 'Hand') page.text(note, 0, 9, { size: 6.5, middle: true });
}
