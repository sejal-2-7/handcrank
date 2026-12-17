/**
 * Reads the printed sheets back. This sees what a person with scissors sees:
 * lines on paper, at their true size, with a few letters on them.
 */

/**
 * @typedef {import('./contact.js').Point} Point
 *
 * @typedef {object} Piece
 * @property {string} kind
 * @property {number} page
 * @property {Point[][]} lines  in mm from the top left of the sheet
 * @property {string[]} texts
 * @property {[number, number, number, number] | undefined} window  the only part of the sheet that shows: left, top, right, bottom
 * @property {Point} from       where the drawing itself starts on the sheet
 */

const MM = 25.4 / 72;

/** @param {Uint8Array} pdf */
export async function readSheets(pdf) {
  const raw = new TextDecoder('latin1').decode(pdf);
  if (!raw.startsWith('%PDF-') || !raw.includes('/Creator(Handcrank)')) throw new Error('This is not a set of sheets printed by Handcrank.');
  const size = /\/MediaBox\[0 0 ([\d.]+) ([\d.]+)\]/.exec(raw);
  if (!size) throw new Error('The size of the paper is missing.');
  const paper = { width: Number(size[1]) * MM, height: Number(size[2]) * MM };
  /** @type {Piece[]} */
  const pieces = [];
  let page = 0;
  for (const found of raw.matchAll(/<<\/Filter\/FlateDecode\/Length (\d+)>>\nstream\n/g)) {
    const start = found.index + found[0].length;
    const packed = pdf.slice(start, start + Number(found[1]));
    const text = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
    pieces.push(...readPage(text, page++, paper.height));
  }
  const title = /\/Title\(((?:\\.|[^\\)])*)\)/.exec(raw)?.[1]?.replace(/\\(.)/g, '$1') ?? '';
  return { paper, pages: page, pieces, title };
}

/** Follows the pen over one page. @param {string} text @param {number} page @param {number} height @returns {Piece[]} */
function readPage(text, page, height) {
  /** @type {Piece[]} */
  const pieces = [];
  /** @type {Piece | undefined} */
  let piece;
  let shift = { x: 0, y: 0 };
  /** @type {Piece['window']} */
  let window;
  /** @type {{ shift: { x: number, y: number }, window: Piece['window'] }[]} */
  const saved = [];
  /** @type {Point[]} */
  let line = [];
  /** @type {string[]} */
  let words = [];
  const last = (/** @type {number} */ back) => Number(words[words.length - back]);
  const place = (/** @type {number} */ x, /** @type {number} */ y) => /** @type {Point} */ ([(x + shift.x) * MM, height - (y + shift.y) * MM]);

  for (const token of text.match(/\((?:\\.|[^\\)])*\)|[^\s()]+/g) ?? []) {
    switch (token) {
      case 'q':
        saved.push({ shift, window });
        break;
      case 'Q': {
        const before = saved.pop();
        if (!before) throw new Error('A drawing on the sheets ends before it starts.');
        ({ shift, window } = before);
        break;
      }
      case 'cm':
        if (words.slice(-6, -2).join(' ') !== '1 0 0 1') throw new Error('Something on the sheets is not drawn at its true size.');
        shift = { x: shift.x + last(2), y: shift.y + last(1) };
        break;
      case 're': {
        const [left, bottom] = place(last(4), last(3));
        window = [left, bottom - last(1) * MM, left + last(2) * MM, bottom];
        break;
      }
      case 'BMC':
        piece = { kind: String(words.at(-1)).slice(1), page, lines: [], texts: [], window, from: place(0, height / MM) };
        pieces.push(piece);
        break;
      case 'EMC':
        piece = undefined;
        break;
      case 'm':
        line = [place(last(2), last(1))];
        piece?.lines.push(line);
        break;
      case 'l':
        line.push(place(last(2), last(1)));
        break;
      case 'Tj':
        piece?.texts.push(String(words.at(-1)).slice(1, -1).replace(/\\(.)/g, '$1'));
        break;
      default:
        words.push(token);
        continue;
    }
    words = [];
  }
  return pieces;
}
