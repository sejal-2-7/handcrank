/**
 * Uses the page in a real browser, the way a person would.
 *
 * Playwright is not a dependency. Either run `npm install --no-save playwright`
 * or point PLAYWRIGHT at a copy. CHROME can point at the browser to use.
 * With --shots the screens are saved in shots/.
 */

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { checkSheets } from '../src/check/check.js';
import { makeServer } from '../src/server/server.js';
import { readWish } from '../src/wish/wish.js';
import { EXAMPLES } from '../web/examples.js';

const where = process.env.PLAYWRIGHT;
/** @type {any} */
const playwright = await import(where ? pathToFileURL(`${where}/index.mjs`).href : /** @type {any} */ ('playwright')).catch(() => {
  console.error('Playwright was not found. Run: npm install --no-save playwright');
  process.exit(1);
});

const server = makeServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
const base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/`;
const browser = await playwright.chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const context = await browser.newContext({ viewport: { width: 1500, height: 960 }, acceptDownloads: true });
const page = await context.newPage();
/** @type {string[]} */
const problems = [];
page.on('console', (/** @type {any} */ m) => m.type() !== 'log' && problems.push(m.text()));
page.on('pageerror', (/** @type {any} */ e) => problems.push(e.message));

const text = (/** @type {string} */ id) => page.locator(`#${id}`).innerText();
/** After a change the buttons go dark, and come back when the new machine is there. */
const ready = async () => {
  await page.waitForFunction(() => !(/** @type {HTMLButtonElement} */ (document.querySelector('#save')).disabled), null, { timeout: 60_000 });
};
const turns = async (/** @type {number} */ i) => {
  const [n = '0'] = (await page.locator('#outs output').nth(i).innerText()).split(' ');
  return Number(n);
};
const shots = process.argv.includes('--shots');
if (shots) await mkdir('shots', { recursive: true });
const shot = async (/** @type {string} */ file) => {
  if (!shots) return;
  await page.mouse.move(2, 2);
  await page.screenshot({ path: `shots/${file}.png` });
};

let done = 0;
/** @param {string} what @param {() => Promise<unknown>} act */
async function step(what, act) {
  await act();
  done++;
  console.log(`ok ${done} ${what}`);
}

try {
  await step('opens with a machine on the mat', async () => {
    await page.goto(base);
    await ready();
    assert.match(await text('size'), /^12 gears and 1 stop-and-go pair on 8 sticks/);
    assert.equal(await page.locator('.wheel').count(), 15);
    assert.equal(await page.locator('#outs button').count(), 3);
  });

  await step('turns the handle a bit, on and back', async () => {
    for (let i = 0; i < 24; i++) await page.click('#more');
    assert.equal(await turns(1), 0.2);
    assert.equal(await turns(2), 2, 'the fan is at fast');
    for (let i = 0; i < 24; i++) await page.click('#less');
    assert.equal(await turns(2), 0);
  });

  await step('turns the handle by dragging it', async () => {
    const hub = await page.evaluate(() => {
      const crank = /** @type {SVGGraphicsElement} */ (document.querySelector('.crank'));
      const m = /** @type {DOMMatrix} */ (crank.getScreenCTM());
      const at = (/** @type {number} */ x) => new DOMPoint(x, 0).matrixTransform(m);
      const [a, b] = [at(0), at(34)];
      return { x: a.x, y: a.y, r: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) };
    });
    const to = (/** @type {number} */ a) => page.mouse.move(hub.x + hub.r * Math.cos(hub.angle + a), hub.y + hub.r * Math.sin(hub.angle + a));
    await to(0);
    await page.mouse.down();
    for (let i = 1; i <= 40; i++) await to((i / 40) * 2 * Math.PI);
    await page.mouse.up();
    assert.ok(Math.abs((await turns(2)) - 2) < 0.03);
  });

  await step('runs by itself, and stops', async () => {
    const before = await turns(1);
    await page.click('#run');
    await page.waitForTimeout(700);
    await page.click('#run');
    const after = await turns(1);
    assert.ok(after > before);
    await page.waitForTimeout(150);
    assert.equal(await turns(1), after);
  });

  await step('moves the lever: rest lets go, and slow is four times slower than fast', async () => {
    const on = async () => {
      const before = await turns(2);
      for (let i = 0; i < 24; i++) await page.click('#more');
      return Math.abs((await turns(2)) - before);
    };
    const lever = (/** @type {string} */ name) => page.locator('#lever button', { hasText: name }).click().then(() => page.waitForTimeout(700));
    await lever('rest');
    await page.locator('#outs button').nth(2).click();
    assert.equal(await on(), 0);
    assert.match(await text('why'), /rests between two speeds/);
    await lever('slow');
    assert.ok(Math.abs((await on()) - 0.5) < 0.011);
    await lever('fast');
    assert.ok(Math.abs((await on()) - 2) < 0.011);
  });

  await step('explains a wheel that is clicked, and leaves the rest pale', async () => {
    await page.locator('#outs button').nth(1).click();
    assert.equal(await text('whose'), 'Why Sun moves like that');
    assert.match(await text('why'), /Together: 5 turns of the handle for one turn of stick [A-Z]\./);
    assert.equal(await page.locator('.wheel:not(.faint)').count(), 4);
    await shot('shop-window');
  });

  await step('tests the sheets', async () => {
    await page.click('#check');
    await page.waitForFunction(() => /It works/.test(document.querySelector('#report')?.textContent ?? ''), null, { timeout: 60_000 });
    assert.match(await text('report'), /Fan, slow: one turn for 2 turns of the handle/);
  });

  await step('saves a PDF that passes the checker', async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
    assert.equal(download.suggestedFilename(), 'a-shop-window-that-moves.pdf');
    const report = await checkSheets(await readFile(await download.path()), readWish(EXAMPLES[0]));
    assert.equal(report.seen.length, 4);
    const [tab] = await Promise.all([context.waitForEvent('page'), page.click('#open')]);
    await tab.close();
  });

  await step('changes a number in a sentence, and gets another machine', async () => {
    await page.selectOption('#example', '3');
    await page.waitForTimeout(400);
    await ready();
    await page.getByLabel('Handle turns for Hours').fill('6');
    await page.waitForTimeout(400);
    await ready();
    for (let i = 0; i < 24; i++) await page.click('#more');
    assert.ok(Math.abs((await turns(1)) - 0.17) < 0.005);
  });

  await step('adds something, and takes it away', async () => {
    await page.click('[data-add="step"]');
    await page.waitForTimeout(400);
    await ready();
    assert.equal(await page.locator('#outs button').count(), 4);
    await page.locator('.move').last().getByText('Take it away').click();
    await page.waitForTimeout(400);
    await ready();
    assert.equal(await page.locator('#outs button').count(), 3);
  });

  await step('says why something cannot be made, and recovers', async () => {
    await page.getByLabel('Handle turns for Hours').fill('500000');
    await page.waitForSelector('#problem:not([hidden])', { timeout: 60_000 });
    assert.match(await text('problem'), /Hours is out of reach/);
    assert.ok(await page.locator('#save').isDisabled());
    await page.getByLabel('Handle turns for Hours').fill('12');
    await page.waitForTimeout(400);
    await ready();
    assert.ok(await page.locator('#problem').isHidden());
  });

  await step('ignores a number that makes no sense until it does', async () => {
    const box = page.getByLabel('Handle turns for Hours');
    await box.fill('');
    await page.waitForTimeout(450);
    assert.ok(!(await page.locator('#save').isDisabled()), 'the old machine stays');
    await box.fill('12');
    await page.waitForTimeout(400);
    await ready();
  });

  await step('changes the paper and the sticks', async () => {
    await page.locator('summary').click();
    await page.fill('#axle', '5');
    await page.selectOption('#paper', 'Letter');
    await page.waitForTimeout(400);
    await ready();
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
    assert.match((await readFile(await download.path())).toString('latin1'), /MediaBox\[0 0 612 792\]/);
  });

  await step('shows three speeds', async () => {
    await page.selectOption('#example', '2');
    await page.waitForTimeout(400);
    await ready();
    assert.equal(await page.locator('#lever button').count(), 5);
    await shot('three-speeds');
  });

  await step('fits a narrow screen', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('#more').click();
    await shot('narrow');
  });

  assert.deepEqual(problems, []);
  console.log(`\nAll ${done} steps passed, with nothing unexpected in the console.`);
} finally {
  await browser.close();
  server.close();
}
