---
name: release-prep
description: Prepare a site for its public launch or a large release - a release checklist of content, accessibility, performance, security, hosting and search-engine checks, run against the built site and production, with one small pull request per fix; then the operations side, a daily health check of production and private notes of accounts, secrets, costs and renewals. Use when the user asks what is left before launch, to get ready for a public release, or to set up monitoring of a live site.
---

# Prepare a public release

Start from what the project's plan says is left (its tasks in Notion, or its issues), and tell the user which of the steps below are already done.

## 1. Start the checklist

Copy `templates/release-checklist.md` to `docs/release-checklist.md`. Drop rows that do not apply, and add the project's own (e.g. a content repository, unreleased sections, embedded apps). Fill in **Last run** with the date, the commit, and what was tested and what was not. The checklist goes in its own pull request, with the results of the run; every fix it finds gets a pull request of its own.

## 2. Check the built site

Build the site the way production does (the project's build command, not the dev server), and serve it (see the project's `CLAUDE.md`). Then:

- **Links:**
  ```bash
  node "${CLAUDE_SKILL_DIR}/links.cjs" --dist dist --host example.com,www.example.com --external-out <scratchpad>/external.txt
  ```
  Broken internal links and missing anchors are failures. The session usually cannot reach most external sites, so give the user the list in `external.txt`, grouped by the page each link is on, to click through. A long list on one page (a bibliography) is easiest to check there.
- **Accessibility:**
  ```bash
  (cd <scratchpad> && npm install axe-core)
  (cd <scratchpad> && node "${CLAUDE_SKILL_DIR}/axe.cjs" --dist <project>/dist --base http://localhost:4331)
  ```
  For each failing rule, look at an example and decide: a fix, or an accepted gap (by design, or minor), and say why.
- **Keyboard:**
  ```bash
  node "${CLAUDE_SKILL_DIR}/keys.cjs" --url http://localhost:4331/<an ordinary page>/
  ```
  Check that every stop is reachable, in a sensible order, and shows a focus ring, and that a skip link comes first.
- **Performance:** run Lighthouse (`npx lighthouse <url> --chrome-flags="--headless --no-sandbox" --only-categories=performance,accessibility --output=json`, with `CHROME_PATH=/opt/pw-browsers/chromium` in a Claude Code cloud session) on the home page, an ordinary page and the heaviest page. Note the largest bundles from the build's output.
- **Secrets:** search the build for token patterns (`ghp_`, `github_pat_`, `secret_`, `ntn_`, `AKIA`, `xox`, `-----BEGIN`) and for email addresses. Any hit is a failure until explained.

## 3. Check production

With `curl -sI`, against the live site:

- **Headers:** a Content-Security-Policy, `X-Content-Type-Options: nosniff`, a referrer policy and a permissions policy.
- **Caching:** hashed build files (e.g. `/assets/*`) with `Cache-Control: public, max-age=31536000, immutable`, and HTML revalidated. On Cloudflare Workers static assets, that is a `_headers` file in the build.
- **Compression:** `Accept-Encoding: br` gets Brotli.
- **HTTPS:** `http://` answers 301 to `https://`, and a `Strict-Transport-Security` header is sent. If it is not, give the user these steps for Cloudflare: **SSL/TLS → Edge Certificates**, turn on **Always Use HTTPS**, then **Enable HSTS** with a max age of 1 month, subdomains included, preload off. Raise the max age to 6–12 months once a month has passed without trouble. Preloading is very hard to undo.
- **Other addresses:** `www` and any other domains the user owns redirect with a 301 to the same path on the main address. For a second domain on Cloudflare: add it as a zone (Free plan), point the registrar's nameservers at Cloudflare, add proxied placeholder records (`A @ 192.0.2.1`, `CNAME www` to the domain), then a Redirect Rule to `concat("https://<main domain>", http.request.uri.path)`, 301, keeping the query string, and turn on **Always Use HTTPS**.
- **Missing pages** answer 404 with a real page, and **preview builds** send a `robots.txt` that keeps search engines out.

## 4. Search engines

Verifying a domain proves ownership but does not tell a search engine where the sitemap is. Ask the user to:

1. Verify the domain as a whole-domain property in [Google Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters). Bing can import from Google.
2. Submit the sitemap in both: in Google, **Indexing → Sitemaps**, `sitemap.xml`; in Bing, **Sitemaps → Submit sitemap**, the full URL. Both would find it from `robots.txt` eventually, but submitting it is faster and turns on the indexing reports.

## 5. Fix what failed

One pull request per fix, from the latest default branch, each verified the usual way (`verify-visual` for anything visible, tests for logic). Then re-check production once they deploy, and update the checklist's rows and its **Last run** in a follow-up pull request.

## 6. Operations

- **A daily health check:** copy `templates/health-check.sh` to `scripts/health-check.sh` and `templates/health-check.yml` to `.github/workflows/health-check.yml`, and fill in the settings at the top of the script: the site, the pages that must load, the redirects, and the fewest pages the sitemap may list. Run it here first; the certificate check is only meaningful on GitHub's runner, since a cloud session's proxy presents its own certificate. The workflow also runs on the pull request that adds it, which tests it there. A failed run makes GitHub email the owner. GitHub turns off scheduled workflows in a public repository after 60 days without activity; re-enable them from the Actions tab.
- **Private notes, not the repository:** the accounts behind the site, each secret (where it lives, what it is for, when it expires, how to replace it), what alerts the owner to each kind of failure, a troubleshooting list, and costs and renewal dates with the free plan limits. Ask the user for what the session cannot know: the registrar, each domain's price and renewal date, and token expiry dates. Write it on a page in their Notion project (with the agent-written line), not in a public repository. Remind them to turn on auto-renew for their domains, or to set a reminder.
- **No error tracking in readers' browsers** unless the user asks: it adds a third-party script for little benefit on a static site.

## 7. Launch approval

The launch itself is the user's decision. Summarize what passed, what was accepted and why, and what was not checked (e.g. screen readers, Firefox, Safari), and leave it there.
