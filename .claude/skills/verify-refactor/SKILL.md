---
name: verify-refactor
description: Check that a refactor, split or simplification changed no behavior. It captures a web UI's state after clicking every control, in the old build (twice) and the new one, and compares them. Use for any change meant to keep behavior identical, before committing it.
---

# Verify a refactor

A refactor should leave what users see and can do exactly as it was. Type checks and tests catch some of that; this catches the rest, by driving the real UI of the built app, before and after.

## Steps

1. **Build the old version** (the base branch, before your change) into its own folder, and serve it.
   - Use the project's build and serve commands from its `CLAUDE.md`.
   - For Vite, for example: `git stash` or a worktree, `npx vite build --outDir <scratchpad>/dist-old`, then `npx vite preview --outDir <scratchpad>/dist-old --port 5401`.
   - Serve it in the background, and wait until it answers before going on.
2. **Capture it twice.** The second run tells real differences from noise: timing, randomness, animation frames.
   ```bash
   node "${CLAUDE_SKILL_DIR}/capture.cjs" --base http://localhost:5401 --paths-file <scratchpad>/paths.txt --root ".demo" --out <scratchpad>/old-1.json
   node "${CLAUDE_SKILL_DIR}/capture.cjs" --base http://localhost:5401 --paths-file <scratchpad>/paths.txt --root ".demo" --out <scratchpad>/old-2.json
   ```
   - List every page or variant the change touches, one path per line.
   - Narrow `--root` to the part that changed, so unrelated parts of the page don't add noise. Narrow `--controls` if clicking some controls would leave the page (links, for example).
   - Use `--setup` for anything to do after loading.
3. **Build and serve your version** on another port (e.g. 5402), and capture it the same way, into `new.json`.
4. **Compare:**
   ```bash
   node "${CLAUDE_SKILL_DIR}/compare.cjs" <scratchpad>/old-1.json <scratchpad>/old-2.json <scratchpad>/new.json
   ```
   - Every difference is a change in behavior. Fix it, or, if it's intended, say why in the pull request.
   - Investigate before explaining a difference away.
5. **Stop the servers** when done.

## In the pull request

Under `## Verification`, say:

- how many pages and states you compared, and whether they all matched;
- how many states were left out as noisy, and why they were noisy if you know.

For example: "All 211 states across 22 variants match main's build; one state that also differs between two runs of main was left out."

## Limits

- It compares HTML, not pixels: a CSS change needs `verify-visual` too.
- It clicks; it doesn't type, drag or hover. Script those in a `--setup` module if they matter.
- It runs Chromium only.
