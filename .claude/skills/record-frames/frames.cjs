#!/usr/bin/env node
/**
 * Record an interaction frame by frame, to see a glitch that lasts a frame
 * or two (a flash, a seam, a jump) that a settled screenshot never shows.
 * It records the browser's own frames while a steps module drives the page,
 * keeps only the frames where the watched area changed, and writes them and
 * a sheet of them, zoomed.
 *
 *   node frames.cjs --url http://localhost:5501/ --steps steps.cjs --out <dir>
 *     [--device "Pixel 7"] [--width 1280 --height 800] [--scheme dark]
 *     [--clip x,y,width,height] [--zoom 3] [--after 600]
 *
 * The steps module exports `async (page) => {}`: the interaction, e.g. a tap.
 * It can also export `prepare(page)`, run before recording starts, and
 * `clip(page)`, returning {x, y, width, height} to watch, in CSS pixels.
 * --after is how long to keep recording once the steps are done, in ms.
 */

const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');
const { composeSheet } = require(path.join(__dirname, '../screenshot-sheet/sheet.cjs'));

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};

const url = option('url');
const stepsFile = option('steps');
const out = option('out');
const deviceName = option('device');
const scheme = option('scheme', 'light');
const zoom = Number(option('zoom', 3));
const after = Number(option('after', 600));
const clipOption = option('clip');
if (!url || !stepsFile || !out) {
  console.error('Usage: frames.cjs --url URL --steps steps.cjs --out dir [options]');
  process.exit(1);
}
const steps = require(path.resolve(stepsFile));
const run = typeof steps === 'function' ? steps : steps.run;
fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...(deviceName
      ? devices[deviceName]
      : { viewport: { width: Number(option('width', 1280)), height: Number(option('height', 800)) } }),
    colorScheme: scheme,
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForTimeout(800);
  if (steps.prepare) await steps.prepare(page);

  // The area to watch, in CSS pixels; the whole window if none is given.
  const viewport = page.viewportSize();
  let clip = { x: 0, y: 0, width: viewport.width, height: viewport.height };
  if (clipOption) {
    const [x, y, width, height] = clipOption.split(',').map(Number);
    clip = { x, y, width, height };
  } else if (steps.clip) {
    clip = await steps.clip(page);
  }

  // The browser's frames, as it paints them, at the window's size in CSS pixels.
  const frames = [];
  const session = await context.newCDPSession(page);
  session.on('Page.screencastFrame', async ({ data, sessionId }) => {
    frames.push(Buffer.from(data, 'base64'));
    await session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await session.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await page.waitForTimeout(300);

  await run(page);
  await page.waitForTimeout(after);
  await session.send('Page.stopScreencast');

  // Crop each frame to the watched area, in the scratch page's canvas, keeping only the ones that changed.
  const scratch = await browser.newPage();
  const crops = await scratch.evaluate(
    async ({ frames, clip, viewportWidth }) => {
      const kept = [];
      let previous = null;
      for (const [index, src] of frames.entries()) {
        const image = await new Promise((resolve) => {
          const element = new Image();
          element.onload = () => resolve(element);
          element.src = src;
        });
        const scale = image.width / viewportWidth;
        const canvas = new OffscreenCanvas(Math.round(clip.width * scale), Math.round(clip.height * scale));
        const context = canvas.getContext('2d');
        context.drawImage(
          image,
          clip.x * scale,
          clip.y * scale,
          canvas.width,
          canvas.height,
          0,
          0,
          canvas.width,
          canvas.height,
        );
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data.join(',');
        if (pixels === previous) continue;
        previous = pixels;

        const blob = await canvas.convertToBlob({ type: 'image/png' });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        kept.push({ index, png: btoa(binary) });
      }
      return kept;
    },
    {
      frames: frames.map((frame) => `data:image/png;base64,${frame.toString('base64')}`),
      clip,
      viewportWidth: viewport.width,
    },
  );

  const images = crops.map(({ index, png }) => {
    const bytes = Buffer.from(png, 'base64');
    fs.writeFileSync(path.join(out, `frame-${String(index).padStart(3, '0')}.png`), bytes);
    return bytes;
  });
  const sheet = path.join(out, 'sheet.png');
  if (images.length > 0) {
    fs.writeFileSync(
      sheet,
      await composeSheet(images, {
        cols: 3,
        scale: zoom,
        zoom: true,
        labels: crops.map(({ index }) => `frame ${index}`),
      }),
    );
  }

  console.log(`${frames.length} frames recorded, ${images.length} distinct in the watched area; sheet: ${sheet}`);
  await browser.close();
})();
