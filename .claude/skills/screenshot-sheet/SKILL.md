---
name: screenshot-sheet
description: Compose several screenshots into one image, in a grid, for a pull request's description or to compare many shots at once (phone and desktop, light and dark, before and after, or zoomed-in crops at single-pixel scale). Use whenever you have more than two screenshots to show or look at.
---

# Screenshot sheet

`${CLAUDE_SKILL_DIR}/sheet.cjs` draws images into one PNG, in a grid, using a headless browser, so it needs nothing but Playwright.

```bash
node "${CLAUDE_SKILL_DIR}/sheet.cjs" --out sheet.png --cols 3 --scale 0.6 phone-light-a.png phone-light-b.png …
```

- `--cols N`: images per row (default 3).
- `--scale F`: shrink (e.g. `0.5` for desktop shots) or enlarge every image.
- `--zoom`: enlarge without smoothing, to see single device pixels (e.g. `--scale 4 --zoom` on small crops of a seam).
- `--labels`: write each file's name under it.

Tips:

- Take screenshots a person will see at `deviceScaleFactor: 2`, and ones only you look at at `1`. For phones, use Playwright's devices (e.g. `devices['Pixel 7']`), which set their own scale.
- For a PR, lay out one row per theme and one column per state, and say so in the caption.
- To check a seam or a gap, `clip` the screenshot to a small area around it, then compose the crops with `--scale 4 --zoom`.
- When reading pixel values matters more than seeing them, sample them in the page or from the PNG instead: a zoomed image can hide a one-pixel offset.

Write sheets to the scratchpad, not the project. Screenshots for a pull request go to the screenshots repository (see the `open-pr` skill).
