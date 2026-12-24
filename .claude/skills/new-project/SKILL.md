---
name: new-project
description: The playbook for starting a new project in the shared workflow - its repositories, the shared rules and skills, hosting on Cloudflare Workers with a preview build for every branch (and server code in the same Worker, if it has any), and the project's settings - split into what the user does and what the agent does. Use when the user starts a new project, or asks to set one up with acjay/devops.
---

# Set up a new project

Every project in the shared workflow has:

- **its own repository;**
- **a sibling screenshots repository,** `<project>-screenshots`;
- **the shared rules and skills**, synced in from acjay/devops;
- **hosting on Cloudflare Workers:** production from the default branch, and a preview build at its own URL for every other branch.

Some steps happen in the user's browser (GitHub, Cloudflare's dashboard) and some in the session. Walk the user through theirs, with the exact values to enter, and do the rest.

## Before the session: the user

1. **Create the project's repository** on GitHub.
2. **Create `<project>-screenshots`** next to it, with a README, so it has a `main` branch to push to.
3. **Start a session** with both repositories attached, and acjay/devops too, and ask: "set this project up with acjay/devops".

If a repository is missing in the session, attach it, or ask the user to create it.

**For an existing project,** skip what it already has: the repositories, the app, the empty first commit.

## In the session: the agent

### 1. Settle the basics

Confirm with the user, in one question:

- **The project's name:** the repository's name, unless they want another. It becomes the Worker's name and part of every URL.
- **The Cloudflare account's workers.dev subdomain:** `alanjay1`, unless they say otherwise.
- **What it's built with,** if the repository has no app yet.
  - The default for a web app is fakestory's stack: Vite, React and TypeScript, with Vitest and Prettier.
  - Whatever it is, its build has to write static files to a folder.
- **Whether it needs server code:** anything that can't run in the browser, such as calls with an API key, or to a service that doesn't allow browsers. If so, the same Worker that serves the app runs it (see 3a), and the project has secrets.

### 2. Branch

- **An empty repository** has no default branch yet. Start it with an empty commit on `main`, so a pull request has something to merge into:
  ```bash
  git commit --allow-empty -m "Start <project>"
  git -c push.negotiate=true push -u origin main
  ```
- **Otherwise**, branch from the latest default branch.

Then branch for the setup, e.g. `project-setup`.

### 3. The app, if there's none yet

Scaffold it with the chosen stack, so `npm run build` works and writes to an output folder, e.g. `dist/`. Add the type checker and tests the stack uses. Keep it minimal: one page that builds.

### 3a. Server code, if it needs any

The Worker that serves the app runs the server code too, and Cloudflare's Vite plugin runs that same Worker under the dev server, so there's one server, in Cloudflare's runtime, both locally and deployed. For an existing project with a server of its own (Node, say), this means moving that code into the Worker.

1. **Add the packages:** `npm install -D wrangler @cloudflare/vite-plugin`.
2. **Put the server code in its own folder,** e.g. `server/`, with the Worker's entry, e.g. `server/worker.ts`: `export default { fetch(request, env) { … } } satisfies ExportedHandler<Env>`. Give it a path prefix of its own, e.g. `/api/*`; everything else is the app.
   - Read settings and secrets from `env`, the handler's argument, or `import { env } from 'cloudflare:workers'` in other modules. `process.env` isn't there.
   - Use `fetch` for outbound calls. Most SDKs built on `fetch` work.
3. **Add the plugin to `vite.config.ts`:** `plugins: [cloudflare()]`, from `@cloudflare/vite-plugin`. Give Vitest a `vitest.config.ts` of its own, without the plugin, so tests run in Node.
4. **Types:** add `"types": "wrangler types"` to `package.json`'s scripts, and run it once `wrangler.jsonc` is in place (step 5). It writes `worker-configuration.d.ts`; commit it, and leave it out of Prettier.
   - Secrets aren't in `wrangler.jsonc`, so declare them yourself, e.g. in `server/env.d.ts`: `declare namespace Cloudflare { interface Env { EXAMPLE_API_KEY: string } }`.
   - The app and the Worker have different globals (the DOM's, and Cloudflare's), so give each a tsconfig of its own, plus one for the build's config and the tests in Node. Make the root `tsconfig.json` list them as `references`, and add a `"check"` script that type-checks each: `npx tsc --noEmit -p .` doesn't, with references.
5. **Secrets:** copy `templates/dev.vars.example` to `.dev.vars.example`, with a line for each secret. Add `.dev.vars` and `.wrangler/` to `.gitignore`.
6. **Check it:** `npm run dev`, and call the server code's path. A `compatibility_date` newer than the installed runtime supports is an error here; use the date it suggests.

### 3b. Coding practices

These apply to every project, new or existing, that's missing them (see Code style in `WORKFLOW.md`). Copy them from `templates/code/`:

1. **Prettier:**
   - Copy `.prettierrc.json` and `.prettierignore` to the repository's root, and add the build's output folder to `.prettierignore` if it isn't `dist/`.
   - Add the package: `npm install -D prettier`.
   - Add the scripts to `package.json`: `"format": "prettier --write ."` and `"format:check": "prettier --check ."`.
   - Run `npm run format` once, in a commit of its own, so later diffs show only real changes.
2. **The regex helpers**, for a TypeScript project:
   - Copy `src/regex.ts`, and `tests/regex-examples.test-template.ts` as `tests/regex-examples.test.ts`.
     - The template's name keeps it out of test runs: every project gets a copy of these templates in `.claude/skills/`, where Vitest would otherwise find it and fail.
   - The test uses Vitest, and looks for patterns in `src/` and `scripts/`; adjust those folders to the project's.
   - Run the tests. The test checks it finds at least one pattern with examples, so it fails until the project has one.
   - **If the project has no patterns yet,** add the files with the first one. Note in the pull request that the helpers come with it.

### 4. The shared workflow

Run `devops-sync`. It copies the rules and skills in and adds the import to `CLAUDE.md`, creating `CLAUDE.md` if there's none.

Fill in `CLAUDE.md`'s **Project settings**:

- **Preview URL:** `https://<branch>-<project>.<account>.workers.dev`
- **Screenshots repository:** `<owner>/<project>-screenshots`
- **Default branch**, and the **build, serve, format, type-check and test** commands.
  - With the Cloudflare Vite plugin, a build writes the app to `<dir>/client/` and the Worker beside it. `npx vite build --outDir <dir>` and `npx vite preview --outDir <dir> --port <port>` build and serve one, Worker included.
- **With server code,** how to test it without the services it calls, or the secrets (see Verifying changes in the shared workflow): where its outbound URLs are, so a session can point them at a local mock.

Then add the automatic sync, which opens a pull request when the shared files change:

1. **Copy `templates/sync-devops.yml`** to `.github/workflows/sync-devops.yml`.
2. **Check for required checks.** GitHub doesn't start a project's Actions checks by itself for a pull request opened this way. If merging requires a check or status that comes from Actions, add a step that sets the status on the `devops-sync` branch, marked as the project's own, or tell the user they'll need to approve its runs.
3. **Leave `MODE: pull-request`** unless the user asks for direct commits to this project. Advise against those if the project handles user data.

It can run once it's on the default branch, and needs settings that only the user can change: see **On GitHub: the user**, below.

### 5. Hosting

1. **Copy the templates** from `templates/` next to this file, filling in every `{{…}}`. It's `${CLAUDE_SKILL_DIR}/templates/` when this runs as a skill, and `skills/new-project/templates/` in acjay/devops.
   - Copy `wrangler.jsonc` to the repository's root. **With server code,** copy `wrangler-server.jsonc` instead, as `wrangler.jsonc`, and put the settings that aren't secret in its `vars`.
   - Copy `hosting.md` to `docs/hosting.md`. It has parts marked `<!-- static -->` and `<!-- server -->`: keep the kind that fits, delete the other, and delete the markers.
   - Fill in these placeholders:
     - `{{PROJECT}}`, `{{ACCOUNT}}`, `{{DEFAULT_BRANCH}}`
     - `{{TODAY}}`: today's date, YYYY-MM-DD
     - `{{OUTPUT_DIR}}`: the build's output folder
     - `{{BUILD_COMMAND}}`
     - `{{SCREENSHOTS_REPO}}`
     - With server code: `{{SERVER_ENTRY}}`, e.g. `server/worker.ts`, and `{{API_PATHS}}`, e.g. `/api/*`
2. **Unknown paths** (the static template; the server one defaults to a single-page app):
   - If the build writes a `404.html`, keep `"not_found_handling": "404-page"`.
   - For a single-page app that routes in the browser, use `"single-page-application"`.
3. **Add wrangler:** `npm install -D wrangler`.
4. **Add `.node-version`** with the Node version the project builds with, e.g. `22.18`.
5. **Check the configuration:** build, then run `npx wrangler deploy --dry-run`. It validates `wrangler.jsonc` and the build's output without uploading anything. With server code, it also shows the Worker's size: the free plan allows 3 MB, compressed.
   - If it asks to log in, or can't reach Cloudflare from here, say so in the pull request instead.

### 6. The screenshots repository

Make sure it has a `main` branch. If it's empty, give it a README, with the agent-written header, saying what it's for:

- screenshots for the project's pull requests, one folder per pull request (`pr-<number>/`), linked from their descriptions;
- not connected to Cloudflare, so it uses no build quota.

### 7. Open the pull request

Use `open-pr`.

- **The Preview line:** give the URL the branch will have. Note that it works once the user has connected Cloudflare (next).
- **Under Verification:** the build, the dry run, `npm run format:check`, the type checker and tests.

## On GitHub: the user

Give the user these steps with the values filled in. The automatic sync doesn't work without them.

1. **Let the sync open pull requests.** Do this before merging the setup pull request. Go to `https://github.com/<owner>/<project>/settings/actions`, and at the bottom, under **Workflow permissions**, turn on **Allow GitHub Actions to create and approve pull requests**. Then click that section's own **Save** button, which is easy to miss.
2. **Let devops start the sync.** Do this after merging, as devops can't start a workflow that isn't on the default branch yet.
   - **The token:** in the user's own GitHub **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens**, edit the one saved in devops as `SYNC_TOKEN`, and add the project under **Repository access**. The token itself doesn't change, so there's no need to save it again.
   - **The list:** in devops, **Settings** → **Secrets and variables** → **Actions** → **Variables**, add `<owner>/<project>` to `SYNC_PROJECTS`, on a line of its own.
   - **If the project handles user data,** say that the token can start any of its workflows that allows manual runs. The user may prefer to skip this step, and run the sync by hand from the project's **Actions** tab.

If devops's token isn't set up yet, its README has the steps.

## In Cloudflare: the user

Give the user these steps with the values filled in. They're also in the project's `docs/hosting.md`.

1. In the Cloudflare dashboard, go to **Workers & Pages** → **Create** → **Import a repository**. Connect GitHub if asked, and choose the project's repository. **Not the screenshots repository.**
   - **If the repository isn't in the list,** Cloudflare's GitHub app can't see it: it was given access to selected repositories only, and this one wasn't among them. Add it on GitHub: **Settings** → **Applications** → **Cloudflare Workers and Pages** → **Configure** → **Repository access**, add the repository, and save. Then come back and choose it.
2. On **Set up your application**:
   - **Project name:** `<project>`, as in `wrangler.jsonc`.
   - **Build command:** the project's, e.g. `npm run build`.
   - **Deploy command:** `npx wrangler deploy`
   - **Preview command:** `npx wrangler preview`
   - **Enable Preview builds:** on.
   - **Protect with Cloudflare Access:** their choice. Leave it off for open previews. **With server code that calls paid services,** recommend it: otherwise anyone with a URL can spend on the user's accounts.
3. Deploy.
4. **With server code:** add the secrets, once the first deploy has made the Worker. Open it → **Settings** → **Variables and Secrets** → **Add**, type **Secret**, one for each line of `.dev.vars.example`. They apply to preview builds too.

## Confirm it works

1. **Get a preview build of the setup pull request.** Push a commit to its branch, or ask the user to re-run its build in Cloudflare. Cloudflare's bot should comment the preview URL on the pull request.
   - **If no build shows up at all,** with no comment and nothing on the commit's checks, Cloudflare isn't hearing about pushes. The usual cause is that its GitHub app has no access to the repository (step 1 above). Ask the user to check, and to look at the Worker's build history in Cloudflare.
   - A branch pushed before the repository was connected may not be built until its next push.
2. **Load the preview URL.**
   - If this session's network can't reach workers.dev, ask the user to open it and confirm.
   - Check it serves the app, and that an unknown path gets the 404 page (or, in a single-page app, the app).
   - With server code, check a request to it works, which shows the secrets are set.
3. **Merge.** Once the user merges, production deploys from the default branch, to `https://<project>.<account>.workers.dev`.
4. **Run the sync,** once it's merged and the user has done their steps on GitHub. Ask them to run **Trigger syncs** from devops's **Actions** tab, or **Sync devops** from the project's if devops doesn't start it. Then check the **Sync devops** run in the project's **Actions** tab, as devops only reports that it started.
   - **Ask the user to confirm the pull request setting is on and saved,** even if the run succeeds. A new project is already up to date, so the run ends before it needs the setting.
   - **If it fails with "GitHub Actions is not permitted to create or approve pull requests",** the setting is off or wasn't saved. Turn it on, and run the sync again.

## Done

The project is set up when:

- [ ] `CLAUDE.md` imports the shared workflow, and its Project settings are filled in.
- [ ] `.github/workflows/sync-devops.yml` is on the default branch, and a run of it has succeeded.
- [ ] The user has confirmed that Actions can create pull requests, and has added the project to devops's `SYNC_TOKEN` and `SYNC_PROJECTS`, or chosen to run the sync by hand.
- [ ] `wrangler.jsonc`, `docs/hosting.md` and `.node-version` are in place, and the dry run passes.
- [ ] With server code: it runs under `npm run dev`, its types are generated, `.dev.vars.example` lists the secrets, and the user knows to set them in Cloudflare.
- [ ] Prettier is set up with the shared settings, and the code is formatted. In TypeScript, the regex helpers are in place, or will come with the first pattern.
- [ ] The screenshots repository has a `main` branch, and isn't connected to Cloudflare.
- [ ] Branches get preview builds, and the default branch deploys to production.

A custom domain is optional and can come later; `docs/hosting.md` has the steps.
