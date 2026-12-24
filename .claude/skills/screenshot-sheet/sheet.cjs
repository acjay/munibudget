#!/usr/bin/env node
/**
 * Compose images into one sheet, in a grid, for a pull request's description
 * or for looking at many shots at once. Drawn in a headless browser's canvas,
 * so it needs nothing but Playwright.
 *
 *   node sheet.cjs --out sheet.png [--cols 3] [--scale 0.5] [--zoom] [--labels] a.png b.png …
 *
 * --scale shrinks (or enlarges) every image; --zoom enlarges without
 * smoothing, to see single pixels; --labels writes each file's name under it.
 * Also usable from other scripts: require('./sheet.cjs').composeSheet(…).
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

/** Draw the images in a grid; returns the PNG's bytes. */
async function composeSheet(images, { cols = 3, scale = 1, zoom = false, labels = null, gap = 10 } = {}) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const sources = images.map((image) => `data:image/png;base64,${Buffer.from(image).toString('base64')}`);

    const dataUrl = await page.evaluate(
      async ({ sources, cols, scale, zoom, labels, gap }) => {
        const loaded = await Promise.all(
          sources.map(
            (src) =>
              new Promise((resolve, reject) => {
                const image = new Image();
                image.onload = () => resolve(image);
                image.onerror = reject;
                image.src = src;
              }),
          ),
        );

        // Every cell is as big as the biggest image, scaled.
        const labelHeight = labels ? 22 : 0;
        const cellWidth = Math.ceil(Math.max(...loaded.map((image) => image.width)) * scale);
        const cellHeight = Math.ceil(Math.max(...loaded.map((image) => image.height)) * scale) + labelHeight;
        const rows = Math.ceil(loaded.length / cols);

        const canvas = document.createElement('canvas');
        canvas.width = Math.min(cols, loaded.length) * (cellWidth + gap) - gap;
        canvas.height = rows * (cellHeight + gap) - gap;
        const context = canvas.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.imageSmoothingEnabled = !zoom;

        loaded.forEach((image, index) => {
          const x = (index % cols) * (cellWidth + gap);
          const y = Math.floor(index / cols) * (cellHeight + gap);
          context.drawImage(image, x, y, image.width * scale, image.height * scale);
          if (labels) {
            context.fillStyle = '#333';
            context.font = '14px sans-serif';
            context.fillText(labels[index], x + 2, y + cellHeight - 6);
          }
        });
        return canvas.toDataURL('image/png');
      },
      { sources, cols, scale, zoom, labels, gap },
    );

    return Buffer.from(dataUrl.split(',')[1], 'base64');
  } finally {
    await browser.close();
  }
}

module.exports = { composeSheet };

// From the command line.
if (require.main === module) {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const index = args.indexOf(`--${name}`);
    return index === -1 ? fallback : args.splice(index, 2)[1];
  };
  const flag = (name) => {
    const index = args.indexOf(`--${name}`);
    return index !== -1 && args.splice(index, 1).length > 0;
  };

  const out = option('out', 'sheet.png');
  const cols = Number(option('cols', 3));
  const scale = Number(option('scale', 1));
  const zoom = flag('zoom');
  const withLabels = flag('labels');
  if (args.length === 0) {
    console.error('Usage: sheet.cjs --out sheet.png [--cols 3] [--scale 0.5] [--zoom] [--labels] a.png b.png …');
    process.exit(1);
  }

  composeSheet(
    args.map((file) => fs.readFileSync(file)),
    { cols, scale, zoom, labels: withLabels ? args.map((file) => path.basename(file, '.png')) : null },
  ).then((png) => {
    fs.writeFileSync(out, png);
    console.log(`Wrote ${out}`);
  });
}
