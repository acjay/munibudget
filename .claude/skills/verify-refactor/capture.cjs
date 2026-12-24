#!/usr/bin/env node
/**
 * Capture what a UI shows after every interaction, to compare one build
 * with another (see compare.cjs). For each page: its state as loaded, then
 * after clicking each control that was there as it loaded, in turn, a
 * number of rounds (so steppers go both ways), each state the HTML of a
 * root element.
 *
 *   node capture.cjs --base http://localhost:5401 --paths "/,/settings/" --out old-1.json
 *     [--paths-file paths.txt] [--root main] [--controls "button"] [--rounds 2]
 *     [--wait 400] [--width 1100] [--height 900] [--setup setup.cjs]
 *
 * --controls is a selector within --root. --setup names a module exporting
 * `async (page, path) => {}`, run after each page loads (e.g. to dismiss a
 * dialog, or log in). Motion is reduced, so states settle quickly.
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};

const base = option('base');
const out = option('out');
const root = option('root', 'body');
const controls = option('controls', 'button');
const rounds = Number(option('rounds', 2));
const wait = Number(option('wait', 400));
const width = Number(option('width', 1100));
const height = Number(option('height', 900));
const setupFile = option('setup');
const pathsFile = option('paths-file');
const paths = pathsFile
  ? fs
      .readFileSync(pathsFile, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
  : option('paths', '/').split(',');

if (!base || !out) {
  console.error('Usage: capture.cjs --base URL --out file.json [--paths "/a,/b" | --paths-file f] [options]');
  process.exit(1);
}
const setup = setupFile ? require(path.resolve(setupFile)) : async () => {};

/**
 * Ids generated per render (React's useId, e.g. `_r_1a_` or `:r3:`) differ between builds without
 * meaning anything, so they're replaced with a placeholder.
 */
const GENERATED_ID = /_r_[a-z0-9_]+_|:r[a-z0-9]+:/gi;

/** The tag this script puts on each control, to find it again (see below); left out of snapshots. */
const CAPTURE_TAG = / data-capture="\d+"/g;

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width, height } });
  const log = {};

  for (const pagePath of paths) {
    const page = await context.newPage();
    await page.goto(new URL(pagePath, base).href);
    await page.waitForTimeout(wait);
    await setup(page, pagePath);

    const snapshot = async () =>
      (await page.locator(root).first().innerHTML()).replace(GENERATED_ID, 'ID').replace(CAPTURE_TAG, '');
    const states = [await snapshot()];

    // The controls there as the page loads, tagged, so each is clicked in turn even as others appear
    // (a menu's items, say) or go. One no longer there, or hidden, is noted as such, the same in each build.
    const count = await page
      .locator(root)
      .first()
      .evaluate(
        (element, selector) =>
          [...element.querySelectorAll(selector)].map((control, index) => control.setAttribute('data-capture', index))
            .length,
        controls,
      );
    for (let round = 0; round < rounds; round++) {
      for (let index = 0; index < count; index++) {
        const control = page.locator(`[data-capture="${index}"]`);
        if (!(await control.isVisible().catch(() => false)) || !(await control.isEnabled().catch(() => false))) {
          states.push(`(control ${index} not clickable)`);
          continue;
        }
        await control.click({ timeout: 2000 }).catch(() => states.push(`(control ${index} click failed)`));
        await page.waitForTimeout(wait);
        states.push(await snapshot());
      }
    }

    log[pagePath] = states;
    await page.close();
  }

  fs.writeFileSync(out, JSON.stringify(log));
  const total = Object.values(log).reduce((sum, states) => sum + states.length, 0);
  console.log(`${paths.length} pages, ${total} states, written to ${out}`);
  await browser.close();
})();
