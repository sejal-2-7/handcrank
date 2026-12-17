/** Thinks in the background, so that the page never stands still. */

import { checkSheets } from '../src/check/check.js';
import { design } from '../src/plan/design.js';
import { drawPages } from '../src/print/sheets.js';
import { writePdf } from '../src/print/pdf.js';
import { readWish } from '../src/wish/wish.js';

/** @typedef {{ kind: 'design', wish: unknown } | { kind: 'check', pdf: Uint8Array, wish: unknown }} Ask */

addEventListener('message', async ({ data }) => {
  const ask = /** @type {Ask} */ (data);
  try {
    const wish = readWish(ask.wish);
    if (ask.kind === 'check') {
      postMessage({ kind: 'checked', report: await checkSheets(ask.pdf, wish) });
      return;
    }
    const machine = design(wish);
    const pages = drawPages(machine);
    postMessage({ kind: 'designed', machine, sheets: pages.length, pdf: await writePdf(pages, wish) });
  } catch (error) {
    postMessage({ kind: 'failed', asked: ask.kind, message: error instanceof Error ? error.message : String(error) });
  }
});
