/**
 * Writes a PDF from nothing. Only what the sheets need: lines, filled shapes
 * and text in Helvetica. All places are in millimetres from the top left corner.
 */

/** @typedef {import('../shape/gear.js').Point} Point */

/** Widths of the letters of Helvetica, from the space to the tilde, in thousandths. */
const WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278,
  584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
  667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
  278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
/** Printers count in points; there are 72 to an inch. */
export const POINT = 25.4 / 72;

/** How wide a text is, in millimetres. @param {string} text @param {number} size in points */
export function textWidth(text, size) {
  let width = 0;
  for (const letter of text) width += WIDTHS[letter.charCodeAt(0) - 32] ?? 556;
  return (width * size * POINT) / 1000;
}

export class Page {
  /** @param {{ width: number, height: number }} paper in mm */
  constructor(paper) {
    this.paper = paper;
    /** @type {string[]} */
    this.drawn = [];
  }

  /** Everything drawn by `draw` belongs to one piece, so that a reader can tell the pieces apart. @param {string} name @param {() => void} draw */
  piece(name, draw) {
    this.drawn.push(`/${name} BMC`);
    draw();
    this.drawn.push('EMC');
  }

  /** Draws in another place, and only inside a box if one is given. @param {number} x @param {number} y @param {() => void} draw @param {[number, number, number, number]} [box] left, top, width, height */
  at(x, y, draw, box) {
    this.drawn.push('q');
    if (box) this.drawn.push(`${this.#xy(box[0], box[1] + box[3])} ${num(box[2] / POINT)} ${num(box[3] / POINT)} re W n`);
    this.drawn.push(`1 0 0 1 ${num(x / POINT)} ${num(-y / POINT)} cm`);
    draw();
    this.drawn.push('Q');
  }

  /** @param {Point[]} points @param {{ line?: string, thick?: number, fill?: string, open?: boolean, dash?: boolean }} look */
  shape(points, { line, thick = 0.2, fill, open = false, dash = false }) {
    const path = points.map(([x, y], i) => `${this.#xy(x, y)} ${i ? 'l' : 'm'}`).join(' ') + (open ? '' : ' h');
    const pens = [fill && `${rgb(fill)} rg`, line && `${rgb(line)} RG ${num(thick / POINT)} w`, dash ? '[3 2] 0 d' : '[] 0 d'].filter(Boolean).join(' ');
    this.drawn.push(`${pens} ${path} ${fill && line ? 'B' : fill ? 'f' : 'S'}`);
  }

  /** @param {string} text @param {number} x @param {number} y the line it stands on @param {{ size?: number, bold?: boolean, middle?: boolean, ink?: string }} [look] */
  text(text, x, y, { size = 10, bold = false, middle = false, ink = '#1b1b1b' } = {}) {
    if (/[^ -~]/.test(text)) throw new Error(`"${text}" has letters that cannot be printed yet.`);
    const left = middle ? x - textWidth(text, size) / 2 : x;
    this.drawn.push(`BT ${rgb(ink)} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${this.#xy(left, y)} Td (${text.replace(/[\\()]/g, '\\$&')}) Tj ET`);
  }

  /** Breaks a text over lines, and returns where the next one can start. @param {string} text @param {number} x @param {number} y @param {number} width @param {{ size?: number, bold?: boolean }} [look] */
  paragraph(text, x, y, width, look = {}) {
    const size = look.size ?? 10;
    let line = '';
    for (const word of text.split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (line && textWidth(longer, size) > width) {
        this.text(line, x, y, look);
        y += size * 0.5;
        line = word;
      } else line = longer;
    }
    this.text(line, x, y, look);
    return y + size * 0.5;
  }

  /** @param {number} x @param {number} y */
  #xy(x, y) {
    return `${num(x / POINT)} ${num((this.paper.height - y) / POINT)}`;
  }
}

/** @param {Page[]} pages @param {{ title: string }} about @returns {Promise<Uint8Array<ArrayBuffer>>} */
export async function writePdf(pages, { title }) {
  const first = /** @type {Page} */ (pages[0]);
  const page = (/** @type {number} */ i) => 6 + i * 2;
  /** @type {(string | Uint8Array)[]} */
  const objects = [
    // Without this, many programs shrink the page a little, and then nothing fits.
    '<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None/DisplayDocTitle true>>>>',
    `<</Type/Pages/Count ${pages.length}/MediaBox[0 0 ${num(first.paper.width / POINT)} ${num(first.paper.height / POINT)}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Kids[${pages.map((_, i) => `${page(i)} 0 R`).join(' ')}]>>`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>',
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>',
    `<</Title(${title.replace(/[\\()]/g, '\\$&')})/Creator(Handcrank)>>`,
  ];
  for (const [i, { drawn }] of pages.entries()) {
    objects.push(`<</Type/Page/Parent 2 0 R/Contents ${page(i) + 1} 0 R>>`, await squeeze(drawn.join('\n')));
  }
  return assemble(objects);
}

/** @param {string} hex */
const rgb = (hex) => [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');

/** Three decimals are finer than any printer. @param {number} n */
const num = (n) => String(Math.round(n * 1000) / 1000 || 0);

/** @param {string} text @returns {Promise<Uint8Array>} a whole stream object */
async function squeeze(text) {
  const packed = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  return join([bytes(`<</Filter/FlateDecode/Length ${packed.length}>>\nstream\n`), packed, bytes('\nendstream')]);
}

/** Puts the objects one after another, and adds the list of where each one starts. @param {(string | Uint8Array)[]} objects */
function assemble(objects) {
  /** @type {Uint8Array[]} */
  const parts = [bytes('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')];
  let at = /** @type {Uint8Array} */ (parts[0]).length;
  /** @param {Uint8Array} part */
  const add = (part) => {
    parts.push(part);
    at += part.length;
  };
  const starts = objects.map((object, i) => {
    const start = at;
    add(bytes(`${i + 1} 0 obj\n`));
    add(typeof object === 'string' ? bytes(object) : object);
    add(bytes('\nendobj\n'));
    return start;
  });
  const table = starts.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('');
  add(bytes(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<</Size ${objects.length + 1}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${at}\n%%EOF\n`));
  return join(parts);
}

/** One byte for each letter. @param {string} text */
function bytes(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

/** @param {Uint8Array[]} parts @returns {Uint8Array<ArrayBuffer>} */
function join(parts) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
