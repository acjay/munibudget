---
name: verify-visual
description: Compare two builds of a web app pixel by pixel, at phone and desktop widths, in light and dark, and show exactly where they differ. Use for CSS, theming, layout and design-token changes, to check that only intended things changed, and to get before/after screenshots for the pull request.
---

# Verify a visual change

## Steps

1. **Build and serve both versions:** the base branch (old) on one port, your branch (new) on another. Use the project's build and serve commands from its `CLAUDE.md`, as in `verify-refactor`.
2. **List the pages** the change could reach, one path per line. For a shared stylesheet or tokens, that's every page.
   - Add states that show more of the UI (an open menu, a popup, a focused control) in a `--states` module:
     ```js
     module.exports = {
       menu: async (page) => page.getByRole('button', { name: /menu/i }).first().click(),
     };
     ```
3. **Run the diff:**
   ```bash
   node "${CLAUDE_SKILL_DIR}/pixdiff.cjs" --old http://localhost:5301 --new http://localhost:5302 \
     --paths-file <scratchpad>/pages.txt --states <scratchpad>/states.cjs --out <scratchpad>/pixdiff
   ```
   - It shoots each page and state at widths 1280 and 412, in light and dark.
   - For each shot that differs, it prints how many pixels differ and where, and writes old, new and a sheet with the differing pixels in red.
4. **Look at every sheet** that's written (Read the PNG).
   - **Intended:** fine.
   - **Unintended:** fix it. If it's an improvement worth keeping, keep it and call it out in the pull request.
   - **No difference where you expected one:** your change didn't apply where you thought it would. Investigate.
5. **For the pull request,** compose the most telling before/after shots with `screenshot-sheet`, and add them via `open-pr`.

## Tips

- A pure refactor of styles (moving values into variables, say) should show **no** differences. Then the sheet count is the whole verification: "0 of 120 shots differ".
- **Sub-pixel issues** (seams, 1px gaps, misaligned joins) depend on the device pixel ratio. Check those with focused screenshots at `deviceScaleFactor` 2.625 and 3, clipped to the spot and composed with `--zoom`.
- **Animations:** this tool shoots settled states with reduced motion. For what happens during a transition, use `record-frames`.
- Stop the servers when done.
