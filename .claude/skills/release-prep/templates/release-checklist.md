# Release checklist

> 🤖 **Agent-written.** This document was written by an AI agent.

The checks to run before a public launch or a large release, and the results of the last run.

Each check is marked:

- ✅ passes;
- ❌ fails, with what to fix;
- ⚠️ accepted: a known gap, with why it is acceptable for now;
- ⬜ not checked, with what would check it.

## Last run

**YYYY-MM-DD**, on `main` at `<commit>`: <n> prerendered pages, plus the live site at <production URL>.

Automated checks ran in Chromium (Playwright) against a served production build. <Say which browsers and assistive technology were not tested.>

## Content

| Check                                                 | Result |
| ----------------------------------------------------- | ------ |
| The production build succeeds, and every page renders | ⬜     |
| Internal links and `#anchors` resolve                 | ⬜     |
| External links work                                   | ⬜     |
| Drafts and unpublished pages are not reachable        | ⬜     |
| Drafts and unpublished pages stay out of search       | ⬜     |
| Content matches its source (CMS, Notion, docs)        | ⬜     |

## Accessibility

| Check                                                       | Result |
| ----------------------------------------------------------- | ------ |
| Automated scan (axe-core) on every page, light and dark     | ⬜     |
| Text contrast                                               | ⬜     |
| Keyboard: every control can be reached and shows focus      | ⬜     |
| Keyboard: a skip link to the main content                   | ⬜     |
| Scrolling regions can be scrolled by keyboard               | ⬜     |
| Each page has one level-one heading, and levels do not skip | ⬜     |
| Every page has a `<main>` landmark                          | ⬜     |
| Screen readers                                              | ⬜     |

## Performance

| Check                               | Result |
| ----------------------------------- | ------ |
| Lighthouse, simulated phone         | ⬜     |
| Script size                         | ⬜     |
| Long-lived caching for hashed files | ⬜     |
| Compression                         | ⬜     |

## Security and hosting

| Check                                                       | Result |
| ----------------------------------------------------------- | ------ |
| No secrets in the build                                     | ⬜     |
| Security headers on production                              | ⬜     |
| HTTPS only (HSTS, and `http://` redirects)                  | ⬜     |
| Other addresses (`www`, other domains) redirect permanently | ⬜     |
| Missing pages answer 404 with a real page                   | ⬜     |
| Preview builds stay out of search                           | ⬜     |

## Search engines

| Check                                    | Result |
| ---------------------------------------- | ------ |
| The site is verified with search engines | ⬜     |
| Search engines have the sitemap          | ⬜     |

## Operations

| Check                                                                     | Result |
| ------------------------------------------------------------------------- | ------ |
| A daily health check of production runs, and its failures reach the owner | ⬜     |
| Accounts, secrets, costs and renewals are written down (privately)        | ⬜     |
| Domains renew automatically, or have a reminder                           | ⬜     |

## Recovery

| Check                                                                           | Result |
| ------------------------------------------------------------------------------- | ------ |
| Undoing a release is documented                                                 | ⬜     |
| A build that cannot get its content fails, rather than publishing a placeholder | ⬜     |
| Rolling back a deploy                                                           | ⬜     |
