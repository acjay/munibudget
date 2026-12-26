# Hosting and preview builds

> 🤖 **Agent-written.** This document was written by an AI agent.

The site is a Cloudflare Worker: the files `npm run build` produces in `dist/`, served by Cloudflare, and one small script, `worker/index.ts`.

The script answers only `/source/<sha256>.<extension>`: the project's stored copies of the documents its figures came from, which it reads from the private R2 bucket `munibudget-data`. It serves only the files listed in `src/data/sources.json`, and never writes to the bucket. The state's lists of every property (MOD-IV) are not served, because they describe individual homes.

[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) connects it to GitHub:

- **`main` deploys to production,** at `https://munibudget.alanjay1.workers.dev`.
- **Every other branch gets a preview build** at `https://<branch>-munibudget.alanjay1.workers.dev`. The URL stays the same as the branch gets new commits, and pull requests get a comment linking to it. Previews are open to anyone with the link, unless they're protected with Cloudflare Access (below).

## What's in the repository

- `wrangler.jsonc`: the Worker. Its `name` must match the Worker's name in Cloudflare (`munibudget`).
  - It gives the script its bucket twice, as `r2_buckets` for production and again under `previews`, because previews do not take it from the production settings. The bucket must exist in the same Cloudflare account.
  - `.node-version`: the Node version Cloudflare's builds use.
- `wrangler` in `devDependencies`, for the deploy and preview commands.

## One-time setup in Cloudflare

You need a Cloudflare account; the free plan is enough (see Costs below).

1. In the Cloudflare dashboard, go to **Workers & Pages** → **Create** → **Import a repository**. Connect GitHub if asked, and choose this repository.
   - **If the repository isn't in the list,** Cloudflare's GitHub app can't see it: it was given access to selected repositories only, and this one wasn't among them. Add it on GitHub: **Settings** → **Applications** → **Cloudflare Workers and Pages** → **Configure** → **Repository access**, add the repository, and save. Then come back and choose it.
2. On **Set up your application**:
   - **Project name:** `munibudget` (must match `name` in `wrangler.jsonc`).
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy` (production, from `main`).
   - **Preview command:** `npx wrangler preview`, the default. It creates one named preview per branch, whose URL stays the same as the branch gets new commits. If it misbehaves, `npx wrangler versions upload` is the older alternative, with a new URL for every upload.
   - **Enable Preview builds:** on.
   - **Protect with Cloudflare Access:** optional. Leave it off for open previews, or turn it on to require sign-in (free for up to 50 users), and limit the policy to your email address. 3. Don't add build variables or secrets the build doesn't need.
3. Deploy. The first production build runs from `main`.

**Don't import the screenshots repository** (`acjay/munibudget-screenshots`): it holds pull requests' screenshots, and builds of it would only use up build quota.

## A custom domain (optional)

Cloudflare can attach a domain to the Worker once the domain's DNS is on Cloudflare, in the same account:

1. **Add the domain to Cloudflare** (**Add a domain**, Free plan).
2. **Delete imported `A`, `AAAA` or `CNAME` records for the domain itself,** e.g. a registrar's parking page. Keep the rest, like `MX` records for email.
3. **At the registrar, switch the nameservers** to the two Cloudflare shows. Wait until Cloudflare marks the domain **Active**.
4. **Attach it in `wrangler.jsonc`:** `"routes": [{ "pattern": "<domain>", "custom_domain": true }]`. Merge that to `main`. The deploy attaches the domain, and Cloudflare creates its DNS record and certificate. Previews stay on workers.dev.

## Day to day

- **Open a pull request:** Cloudflare builds it and comments with the preview URL.
- **Merge to `main`:** production updates.
- **A failed build** doesn't replace what's live.
- **No build at all** (no comment on the pull request, nothing in the Worker's build history): Cloudflare isn't hearing about pushes. Check that its GitHub app can see this repository (setup step 1). A branch pushed before the repository was connected may not be built until its next push.

## Checking locally

Run `npm run build`, then `npx wrangler dev`. It serves the build as Cloudflare will, with an empty bucket of its own on your computer. To try a stored copy, put a file there first: `npx wrangler r2 object put munibudget-data/files/<sha256>.<extension> --file <file> --local`.

## Costs

The free plans cover this (check Cloudflare's current pricing pages):

- **Workers:** requests for static files are free and unlimited. Requests for stored copies run the script, which counts toward the free plan's 100,000 requests a day.
  - **R2:** each stored copy opened is one read, of the 10 million a month that are free, and downloads cost nothing.
  - **Builds:** 500 a month across the account, one at a time. Every push to a branch of a connected repository is one build.
- **Access** (optional sign-in for previews): free for up to 50 users.
