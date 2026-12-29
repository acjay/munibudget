# Shared workflow

> 🤖 **Agent-written.** This document was written by an AI agent.

How work is done in every project that imports this file (see [acjay/devops](https://github.com/acjay/devops)). The project's own `CLAUDE.md` adds what's particular to it, under **Project settings**: its preview URL, screenshots repository, build and serve commands, and formatter. Where the two disagree, the project's file wins.

## Mark agent-written documents

Any document an agent writes, in the repository or in Notion, starts with a small header saying so, right below its title:

- Markdown in the repo: `> 🤖 **Agent-written.** This document was written by an AI agent.`
- Notion pages: a gray line at the top of the page, `🤖 Agent-written: this page was written by an AI agent.`

Keep the header when editing such a document. Don't add it to documents a person wrote.

## Pull requests

- **One improvement per pull request.** A pass over the codebase becomes several small pull requests, each one reviewable on its own, not one big one.
- **Branch from the latest default branch.** Fetch first; never commit to the default branch itself.
- **Stack work that builds on an unmerged pull request:** target the earlier pull request's branch, not the default branch, so its diff shows only the new work. Keep it up to date by merging the base branch into it, never by rebasing or force-pushing. Once the base merges, retarget the stacked pull request to the default branch.
- **Start the description with its preview build's URL:** `**Preview:** <url>`, from the project's preview URL pattern. Branch names in it are lowercased, with characters other than letters and digits turned into `-`. The host's bot may comment with the link, but sometimes doesn't.
- **Say what was verified, and how,** under a `## Verification` heading: the commands run, what was compared, and what each check found. Say plainly what wasn't verified, e.g. a browser that couldn't be tested here.
- **Keep the description current.** When a later commit changes what the pull request does, update the description to match. Replace screenshots that no longer match what the pull request does, or say plainly which ones show an earlier state.
- **Before a follow-up, check what actually merged.** A pull request can merge before its last commits are pushed. Compare `git log origin/<default>..origin/<branch>`. If commits were left behind, cherry-pick them onto a new branch from the default branch and open a follow-up pull request that says so.
- **The user merges pull requests.** Don't merge one, and don't ask whether to: once it's ready, say so and move on. Merge only if the user asks you to.
- **Leave shared workflow syncs to the user.** Pull requests from the `devops-sync` branch bring in changes to this workflow. Never merge one, or commit to its branch, unless the user asks: their review is what keeps a change to devops from reaching the project unseen.

## Review comments

- **Watch your pull requests.** After opening one, subscribe to its activity (in a Claude Code cloud session, `subscribe_pr_activity`), so comments, reviews, and build results come to the session as they happen, rather than polling.
  - Watching costs nothing while the pull request is quiet. Each event that arrives wakes the session for a short turn, which does use usage. The host's bot editing its build comment counts as an event, so a busy stack costs a little on every push.
- **Answer every comment that asks for a change.** Make the change, merge it up any stack, then reply on the comment's thread: what changed, and in which commit. If it can't or shouldn't be done, reply saying why instead.
- **A comment that starts `Style:` or `Code style:` is a rule for every project,** not just that line. Fix it across the codebase (in its own pull request if it touches more than the one under review), and add the rule to **Code style** below, in a pull request to acjay/devops. A rule that only fits one project goes in that project's `CLAUDE.md` instead.

## Hosting

- **Projects host on Cloudflare Workers by default:** production from the default branch, and a preview build at its own URL for every other branch.
- **The setup** is in devops's [`new-project` playbook](https://github.com/acjay/devops/blob/main/new-project/SKILL.md), and each project's `docs/hosting.md`.
- **Change the host's configuration** (`wrangler.jsonc`) in a pull request like any other change. Its preview build is the test.
- **Secrets** (API keys, tokens) live in the host's settings, and locally in a file git ignores, e.g. `.dev.vars`. Never in the repository. List the ones the project needs in an example file, e.g. `.dev.vars.example`.

## Screenshots

- When you take screenshots of a change, put them in the pull request's description.
- **Keep them out of the project's own repository and branches:** the host builds every pushed branch, which uses build quota. Store them in the project's screenshots repository instead, which isn't connected to the host, one folder per pull request (`pr-<number>/`).
- **Link them by raw URL:** `https://raw.githubusercontent.com/<owner>/<screenshots-repo>/main/pr-<number>/<name>.png`.
- **Don't mention pull request numbers in commit messages there,** so those commits stay out of pull request timelines.
- **Push with `git -c push.negotiate=true push`,** so a shallow clone sends only what's new.
- The `open-pr` skill does all of this in order: it opens the pull request to get its number, pushes the screenshots, then links them.
- **Compose several shots into one sheet** (`screenshot-sheet` skill) rather than many separate images: phone and desktop, light and dark, and before and after.

## Verifying changes

Check every change before calling it done, against the built app, not only the dev server. Pick the check that fits the change:

- **A refactor** (no change in behavior intended): capture the UI's state after every interaction in the old build and the new one, and compare them (`verify-refactor`). Capture the old build twice, to tell real differences from noise.
- **A visual or CSS change:** take screenshots of the old and new builds at phone and desktop widths, in light and dark, and diff them pixel by pixel (`verify-visual`). Look at every difference, and confirm each one is intended. Report any unintended one, even if it's an improvement.
- **A glitch that lasts a frame or two** (a flash, a seam, a jump): record the interaction frame by frame and look at the frames that changed (`record-frames`). Reproduce it before fixing it, and record again after, to show it's gone.
- **Sub-pixel seams and gaps** often show only at fractional device pixel ratios. Check at 2.625 and 3 as well as 1 and 2.
- **Motion:** check with reduced motion too.
- **Code that calls other services** (an API, a data source): when the session can't reach them, or has no keys, check the code end to end against local mocks.
  - Run a small mock of each service, point the code at it temporarily, and use placeholder secrets.
  - Revert all of that before committing, and say in the pull request what was mocked.
  - A mock shows the code's own logic and wiring work, not how it fares with the real services. Say so, and name the check that would show it, e.g. trying the preview build once its secrets are set.
- **If a browser that matters can't be tested here** (e.g. Firefox on Android, when only Chromium is installed), say so, and say what would show the fix worked.

Run the project's formatter, type checker, and tests before every commit.

## Reporting back

- **Say what was done, what was verified, and what wasn't,** in plain terms.
- **When a fix can't be confirmed here,** say so plainly, give the likely cause and why, and what to try next if it doesn't work.
- **When the user's report and your check disagree** (e.g. a glitch you can't reproduce), believe the report. Look for what differs: the browser, device, timing, or interaction.

## Code style

### Formatting

- **Format with Prettier** (`npm run format`, which runs `prettier --write .`), and check it with `npm run format:check` before every commit.
- **The shared settings** are single quotes, no semicolons at the ends of statements, and lines up to 120 characters wide (`.prettierrc.json`).
- **Leave generated files and lockfiles out** with `.prettierignore`, e.g. `dist/` and `package-lock.json`.
- **A project in a language Prettier doesn't cover** uses that language's standard formatter, named in its Project settings.

### Readable code

- **Blank lines:**
  - between logical chunks of code;
  - before every comment, unless it opens a block;
  - after every early `return`, `continue`, `break`, or `throw`.
- **Descriptive names, never single letters,** not even in a lambda, a loop, or a `catch`: name a variable for what it holds, e.g. `candidate`, `error`, `fraction`.
- **Brief comments on intent:** why, not what.
- **Name booleans for what they say,** with `is` or `are` (`isTrip`, `isPaused`), or `has`, `was`, `can`, or `should` where `is` reads awkwardly (`hasArrived`, `shouldWaitForMovement`). Functions that answer yes or no too (`isFirstVisit()`). Names fixed from outside, such as database columns or another app's API fields, keep theirs.
- **Name and document constants** outside the expressions that use them, e.g. `const METERS_PER_MILE = 1609.344` with a comment on what it is, rather than a bare `1609.344` in a calculation. Share one definition wherever the same number is needed.
- **Use structured types, not strings,** for values that aren't truly free text: a union of literals, a discriminated union, or a number type. Text can come in as a string (a link, a form, data saved by an older version), but turn it into the constrained type where it enters, and work with that type everywhere after.
- **Document each module's main entry points:** what they do, what they take, and how they fail.
- **Comment each call to an outside API:** which API it is, with a link to its docs, and what the call asks for.
- **In TypeScript, prefer `type` to `interface`,** e.g. `type Fix = LatLon & { … }` rather than `interface Fix extends LatLon`.
- **In TypeScript, give every top-level function an explicit return type,** so a reader can see what it gives back without working it out from the body. A hook that returns several things returns a named, documented type.
- **Avoid names that clash with the project's own vocabulary.** In a music project, `noteInput` reads as a musical note, not "take note of the input"; `detectTouchMode` says what it does.
- **Name UI event callbacks `handle…`, and props that take callbacks `on…`:** `onClick={handleTap}`. A function that changes state, which handlers call, is named for what it does instead, e.g. `openPart` or `closeMenu`.

### Comments and documentation

Write comments for a reader who does not yet know how the code works.

- **Start a doc comment by saying what the thing is,** as a noun phrase: "The story map: a table of contents drawn as a row of pills". Not a fragment that assumes context, such as "Where you are in the story".
- **Open a module's or a large component's comment with its purpose,** in plain terms, then its main pieces. Put the significant design decisions after that, under a heading (e.g. `## Interaction design`), and the finer details in the comments on the functions that handle them.
- **No contractions** ("it is", not "it's"; "does not", not "doesn't"), and no clipped or poetic phrasing. Full, plain sentences read more easily when someone is puzzling over code.
- **Name the things the comment talks about** by the names the code uses, and say what a ref, flag, or parameter holds, rather than leaving the reader to infer it.
- **Put a comma before the last item in a list** of three or more: "schools, town, and county", not "schools, town and county". This goes for all text: a site's own text, comments, documents, and pull requests. Code that joins a list for display uses `Intl.ListFormat` with the `en-US` locale, which adds the comma (`en-GB` does not).

For example, this comment on a hook is hard to follow: it starts without saying what the hook is, uses contractions, and leans on phrases such as "scrolling the page on" and "let go, not followed":

```ts
/**
 * The row's sideways scrolling. It rests with the part you're in showing: at
 * its start, unless that part's past the window's edge, then lined up with
 * the text. Once you've scrolled it, scrolling the page on a little sends it
 * back there, closing any part you'd opened.
 *
 * A mouse drags it, as a finger swipes it: pressed and moved, the row
 * follows, and the click that ends the drag is let go, not followed.
 */
```

The same comment, written for a newcomer:

```ts
/**
 * A hook that scrolls the story map's row of pills sideways, for when the row
 * is wider than the window.
 *
 * At rest, the row is scrolled so that the reader's current part is visible:
 * at the start of the row if it fits there, otherwise lined up with the text.
 * If the reader scrolls the row away, then scrolls the page a little, the row
 * scrolls back to that position and any part they opened closes.
 *
 * With a mouse, the row can be dragged, as a finger swipes it on a phone. The
 * click that ends a drag is cancelled, so dragging over a link does not
 * follow it.
 *
 * Takes a ref to the current part's list item, the current page's ID (to
 * scroll back when the page changes), and a function that closes the map.
 * Returns a ref for the scrolling element and a pointer-down handler that
 * starts a drag.
 */
```

### Data from outside

- **In TypeScript, parse data from outside the program with Zod schemas,** never by casting it or checking it by hand. That's anything the program didn't make itself: request bodies and query strings, other services' responses, files, and whatever it reads back from storage (`localStorage`, a database).
  - Parsing gives typed data, or an error that says which field is wrong. Use `safeParse` where a bad input gets an answer, e.g. a 400 that names the field.
  - Let the schema convert values too (`z.coerce.number()`, `.default()`, `.transform()`), so the code after it gets values it can use.
  - Where a type is shared with code that doesn't load Zod (e.g. a browser app), declare the `type`, and hold its schema to it with `satisfies z.ZodType<…>`.
- **For an HTTP API,** declare each route's inputs and outputs as Zod schemas (e.g. with Hono's `@hono/zod-openapi`), so the same schemas check each request and generate the API's OpenAPI spec.
- **In another language,** use its standard equivalent, e.g. Pydantic in Python or serde in Rust.

### Regular expressions

- **Name capture groups,** e.g. `(?<letter>[A-G])`, and read them by name, never by position.
- **Use `(?:…)` for groups that only group.**
- **To replace by named group,** use `replaceMatches` from `src/regex.ts`: it gives a `.replace` callback the groups by name.
- **Give a pattern that does real work examples,** with `withExamples` (also in `src/regex.ts`), right where it's defined: what it matches, with what each group captures, and what it rejects.
  - `tests/regex-examples.test.ts` finds every pattern with examples and checks them all, so the examples can't drift from the pattern.
  - Tiny, obvious patterns (`/\s+/`, `/-/g`) don't need examples.
- **A project without these helpers** adds them from devops's `new-project` templates ([`new-project/templates/code/`](https://github.com/acjay/devops/tree/main/new-project/templates/code)).
- **In another language,** follow the same rules in its own way: named groups, and examples checked by a test.

### Changing code

When splitting up or simplifying code, keep its behavior identical unless the pull request says otherwise, and verify it (see above).
