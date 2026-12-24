#!/usr/bin/env node
/**
 * Screenshot pages in two builds, at phone and desktop widths, in light and
 * dark, and compare them pixel by pixel. For each that differs, it writes
 * the old and new shots and a sheet of old, new and the differing pixels
 * highlighted, and prints how many pixels differ and where.
 *
 *   node pixdiff.cjs --old http://localhost:5301 --new http://localhost:5302 --out <dir>
 *     [--paths "/,/about/"] [--paths-file paths.txt] [--widths 1280,412]
 *     [--schemes light,dark] [--states states.cjs] [--wait 300] [--full]
 *
 * --states names a module exporting { name: async (page, path) => {} }:
 * each is applied after the page loads (opening a menu, say), and shot too.
 * Without --full, shots are of the window; with it, of the whole page.
 * Motion is reduced, so pages settle.
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { composeSheet } = require(path.join(__dirname, '../screenshot-sheet/sheet.cjs'));

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};

const oldBase = option('old');
const newBase = option('new');
const out = option('out');
const widths = option('widths', '1280,412').split(',').map(Number);
const schemes = option('schemes', 'light,dark').split(',');
const wait = Number(option('wait', 300));
const fullPage = args.includes('--full');
const statesFile = option('states');
const pathsFile = option('paths-file');
const paths = pathsFile
  ? fs
      .readFileSync(pathsFile, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
  : option('paths', '/').split(',');

if (!oldBase || !newBase || !out) {
  console.error('Usage: pixdiff.cjs --old URL --new URL --out dir [--paths "/a,/b" | --paths-file f] [options]');
  process.exit(1);
}
const states = { plain: async () => {}, ...(statesFile ? require(path.resolve(statesFile)) : {}) };
fs.mkdirSync(out, { recursive: true });

/** How many pixels differ, the box around them, and an image with them highlighted in red. */
async function diffImages(page, a, b) {
  const result = await page.evaluate(
    async ({ a, b }) => {
      const load = (src) =>
        new Promise((resolve) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.src = src;
        });
      const [first, second] = await Promise.all([load(a), load(b)]);
      const width = Math.max(first.width, second.width);
      const height = Math.max(first.height, second.height);

      const pixels = (image) => {
        const canvas = new OffscreenCanvas(width, height);
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, width, height);
      };
      const [x, y] = [pixels(first), pixels(second)];

      // The new shot, faded, with every differing pixel in red.
      const highlight = new ImageData(width, height);
      let count = 0;
      let box = null;
      for (let i = 0; i < x.data.length; i += 4) {
        const differs = x.data[i] !== y.data[i] || x.data[i + 1] !== y.data[i + 1] || x.data[i + 2] !== y.data[i + 2];
        if (differs) {
          count++;
          const px = (i / 4) % width;
          const py = Math.floor(i / 4 / width);
          box = box
            ? {
                left: Math.min(box.left, px),
                top: Math.min(box.top, py),
                right: Math.max(box.right, px),
                bottom: Math.max(box.bottom, py),
              }
            : { left: px, top: py, right: px, bottom: py };
          highlight.data.set([255, 0, 0, 255], i);
        } else {
          const gray = (y.data[i] + y.data[i + 1] + y.data[i + 2]) / 3;
          highlight.data.set([gray, gray, gray, 70], i);
        }
      }

      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext('2d').putImageData(highlight, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { count, box, size: { width, height }, highlight: btoa(binary) };
    },
    { a: `data:image/png;base64,${a.toString('base64')}`, b: `data:image/png;base64,${b.toString('base64')}` },
  );
  return { ...result, highlight: Buffer.from(result.highlight, 'base64') };
}

(async () => {
  const browser = await chromium.launch();
  const scratch = await browser.newPage();
  let total = 0;
  const differing = [];

  for (const scheme of schemes) {
    for (const width of widths) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        colorScheme: scheme,
        reducedMotion: 'reduce',
      });

      const shoot = async (base, pagePath, state) => {
        const page = await context.newPage();
        await page.goto(new URL(pagePath, base).href);
        await page.waitForTimeout(wait);
        await states[state](page, pagePath);
        await page.waitForTimeout(wait / 2);
        const shot = await page.screenshot({ fullPage });
        await page.close();
        return shot;
      };

      for (const pagePath of paths) {
        for (const state of Object.keys(states)) {
          total++;
          const [before, after] = [await shoot(oldBase, pagePath, state), await shoot(newBase, pagePath, state)];
          if (before.equals(after)) continue;

          const diff = await diffImages(scratch, before, after);
          if (diff.count === 0) continue; // Encoded differently, drawn the same.

          const name = `${scheme}-${width}-${pagePath.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home'}-${state}`;
          fs.writeFileSync(path.join(out, `${name}-old.png`), before);
          fs.writeFileSync(path.join(out, `${name}-new.png`), after);
          fs.writeFileSync(
            path.join(out, `${name}-sheet.png`),
            await composeSheet([before, after, diff.highlight], { cols: 3, labels: ['old', 'new', 'differs'] }),
          );
          const { left, top, right, bottom } = diff.box;
          differing.push(name);
          console.log(`DIFF ${name}: ${diff.count} pixels, in x ${left}–${right}, y ${top}–${bottom}`);
        }
      }
      await context.close();
    }
  }

  console.log(`${differing.length} of ${total} shots differ${differing.length ? `; sheets in ${out}` : ''}`);
  await browser.close();
})();
