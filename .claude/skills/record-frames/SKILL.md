---
name: record-frames
description: Record a web interaction frame by frame and show only the frames that changed, zoomed, to catch glitches that last a frame or two - a flash, a line, a seam, a jump during a transition - which settled screenshots never show. Use when someone reports a brief visual glitch, before and after fixing it.
---

# Record frames

A glitch someone sees "for about a frame" usually comes from an intermediate state: a transition the browser is part-way through, styles that apply a frame late, or a layout that settles after the first paint. Screenshots of the settled page show nothing. Recording every painted frame does.

## Steps

1. **Build and serve** the app, with the project's commands.
2. **Write a steps module** in the scratchpad that performs the interaction:
   ```js
   // steps.cjs
   module.exports = async (page) => {
     // A tap, as on a phone: find the element, then tap its middle.
     const box = await page.getByRole('button', { name: 'Menu' }).boundingBox();
     await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
   };

   // Optional: the area to watch, in CSS pixels. Small areas make the sheet easier to read.
   module.exports.clip = async (page) => {
     const box = await page.locator('.menu').boundingBox();
     return { x: box.x - 10, y: box.y - 10, width: box.width + 20, height: 60 };
   };
   ```
3. **Record it**, on the kind of device the report came from:
   ```bash
   node "${CLAUDE_SKILL_DIR}/frames.cjs" --url http://localhost:5501/ --steps <scratchpad>/steps.cjs \
     --device "Pixel 7" --scheme dark --out <scratchpad>/frames
   ```
   - It writes each distinct frame of the watched area, and `sheet.png` with all of them, zoomed.
4. **Read the sheet,** frame by frame. Find the frame where the glitch shows, and work out which property is mid-change there.
   - Common culprits: `transition` on a property that should change at once, a `:has()` or other style applied a frame late, a layout effect that runs after paint, or a fill or edge drawn by one element over another.
5. **Fix it, and record again** with the same steps, to show the glitch is gone.
   - Put both sheets in the pull request, or describe them: "frames 3–7 showed the fill's edge; after the fix, every frame is clean."

## Limits

- **Chromium only.** If the report came from another browser and Chromium doesn't show the glitch, say so. Explain the likely cause and why. Don't claim it's fixed until the user confirms.
- **Frames are captured at the window's size in CSS pixels**, so sub-pixel detail is lost. For seams, also take clipped screenshots at `deviceScaleFactor` 2.625 or 3 (see `screenshot-sheet`).
- **Very fast interactions can drop frames** from the recording. Repeat a run before concluding a frame never happens.
