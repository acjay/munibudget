# Data pipeline: storing, sourcing and refreshing the data

> 🤖 **Agent-written.** This document was written by an AI agent.

This is the plan for how munibudget's data is collected, stored and traced to its sources as the project grows past its first six towns. It is a design: nothing in it is built yet, except where it says so.

It replaces the hand-offs used so far, where a session on the user's computer downloaded files and the user passed summary files to this repository's session in the chat. [`data-collection.md`](data-collection.md) still describes _what_ to collect: the sources, the town tiers and the checks. This document describes _where it goes and how it moves_.

## Goals

1. **Every figure on the site is traceable.** A reader can open the exact file a figure came from, both at the government site that published it and as a copy kept by the project, and can see where in the file to look. A figure worked out from other figures says how.
2. **All data lives in the cloud,** not on anyone's computer: original files in Cloudflare R2, the pipeline and its smaller tables in a git repository.
3. **Fetches are repeatable.** How to get each source, and what was learned getting it, is written down and scripted, so the next year's file, or the next town, costs little.
4. **Two Claude Code cloud sessions share the work** through GitHub, with a durable record of what was asked and what was done: a _fetch session_ that collects data, and a _site session_ (this repository's) that builds the site.

## Where things stand

The download session on the user's computer (its repository is called `nj-municipal-finance`) has built far more than summary files. Its own reports, dated 2026-12-23, describe it; the points that shape this plan:

- **A working pipeline,** in Python: about 50 numbered scripts that download, parse, check and spot-check, with a written method for every source (`docs/methodology.md`) and a log of every gap (`docs/gaps.md`). Every download goes through one function that records the file in a manifest (`data/raw/manifest.csv`: path, source, URL, date, SHA-256, notes), skips files already recorded, retries server errors, slows down when rate-limited, and logs failures. This is most of what the plan below calls recipes, already written.
- **Statewide tables for all 564 towns, 2016–2026:** property value by class, levies by component, equalization ratios, average residential bills, the state's User-Friendly Budget database (budgets, debt, PILOTs, staffing), school finance and outcomes, and Census tables. Some are large: school outcomes are about 2 million rows (380 MB as one file), budget appropriations about 460,000.
- **Town documents** (budgets, audits, annual financial and debt statements) for Tier 1 (5 of 6 towns), Tier 2 (15 of 19) and Tier 3 (15 of 19), about 21 GB in all, including the statewide MOD-IV tax lists at 260–290 MB a year. Tiers 4–6 have not been started.
- **OCR** of scanned budgets with Tesseract, done for Tier 2 (4,171 pages in 48 minutes), with strict rules: a figure is kept only if the exact form code and an exact dollars-and-cents amount are read, and every OCR figure is marked as such. Tier 1's and Tier 3's scanned files are not done yet.
- **Blocks are respected.** Sites that refuse scripts (Highland Park, Old Bridge, Monroe, Millburn, Maplewood, Montclair) were not worked around; their documents need a person to save them, or a public records (OPRA) request.

The plan keeps all of this. It moves it to the cloud, makes the source of every figure a link rather than a file path, and turns the method notes into recipes a cloud session can run.

## Overview

```
 government sites ──fetch──▶  fetch session  ──upload──▶  R2: munibudget-data
 a person's saved files ─────────▶  │                    (original files, by hash;
                                    │                     large tables; OCR text)
                                    │ pull request              ▲
                                    ▼                           │ served at /source/<hash>
                    repo: acjay/munibudget-data ──pinned commit──▶ repo: acjay/munibudget (site)
                    (pipeline, recipes, source records,          (site session)
                     smaller tables, gaps, known issues)
```

## Where things live

| What                                       | Where                                          | Written by                    | Lifetime                |
| ------------------------------------------ | ---------------------------------------------- | ----------------------------- | ----------------------- |
| Files from the download session            | R2 `munibudget-staging`, `2026-12/`            | the download session          | until a table uses each |
| Files a person saves, on arrival           | R2 `munibudget-staging`, `saved/`              | the user                      | until registered        |
| Original files                             | R2 `munibudget-data`, `files/`                 | the fetch session             | permanent               |
| Large tables, OCR text                     | R2 `munibudget-data`, `tables/` and `derived/` | the fetch session             | replaced by new runs    |
| The pipeline, recipes, source records      | `acjay/munibudget-data`                        | the fetch session             | permanent, versioned    |
| Smaller tables, gaps, known issues         | `acjay/munibudget-data`                        | the fetch session             | permanent, versioned    |
| Requests for data, questions, manual saves | GitHub issues on `acjay/munibudget-data`       | the site session, or the user | closed when done        |
| Which data the site shows                  | `acjay/munibudget`, `data.lock.json` (new)     | the site session              | replaced on each update |

## Original files in R2

- **Key:** `files/<sha256>.<extension>`. The extension is for people; the hash identifies the file.
- **Never overwritten or deleted.** When an agency republishes a file with changes, the new file gets a new hash and a new key, and both versions stay.
- **What is kept:** every file a table cites, and every file a recipe needs to produce a table. MOD-IV tax lists are kept even though only their totals by class are used, because those totals cite them. Downloads that nothing uses yet are not copied here: they stay in `munibudget-staging` until a table first uses them.

## Source records

The download session's manifest becomes one record per source, in the data repository at `sources/<publisher>/<series>/<year>/<scope>.json`. The path is the source's id.

```json
{
  "id": "nj-taxation/abstract-of-ratables/2024/middlesex",
  "title": "2024 Abstract of Ratables, Middlesex County",
  "publisher": "New Jersey Division of Taxation",
  "covers": { "year": 2024, "towns": "county:12" },
  "originalUrl": "https://www.nj.gov/treasury/taxation/…/Middlesex2024.xlsx",
  "foundAt": "https://www.nj.gov/treasury/taxation/…",
  "recipe": "nj-taxation/abstract-of-ratables",
  "versions": [
    {
      "sha256": "9f2c…e1",
      "bytes": 412398,
      "mediaType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "retrievedAt": "2026-12-20T15:04:00Z",
      "etag": "\"6a1f…\"",
      "lastModified": "2024-03-11T00:00:00Z",
      "origin": "fetched"
    }
  ]
}
```

- **`originalUrl`** is the file itself; **`foundAt`** is the page that links to it, which the download session's link lists (`_links.tsv`, column `found_on`) already record for town documents.
- **`origin`** says how a version was obtained:
  - `fetched`: downloaded from `originalUrl` by a script;
  - `staged`: from the download session, not yet confirmed against the original;
  - `saved`: saved by a person from a page a script could not read (see "Files a person saves");
  - `request`: from a public records request, with no public address.
- **A source no longer online** keeps its record, with `"originalUnavailable": "<date checked>"`. The project's copy is then the only public one, which is part of why it keeps copies. South Plainfield's documents from before 2022 are already gone from its site.
- **Towns are identified by the state's DLGS code** (Metuchen is 1210). The Division of Taxation numbers about 100 towns differently (Metuchen is 1209 there), so its files are joined through the crosswalk table the download session built, and records never mix the two.

## Tables

The download session's tidy tables carry over, with their columns and partitioning, as the pipeline's output. They are statewide tables, one per subject (`ratables`, `tax_levies`, `muni_revenues`, `school_finance` and so on), not one file per town.

### Every row says where it came from

Today each row has `source_file` (a path on the user's computer) and `source_locator` (a sheet and cell, a PDF page and form code, or a note). These become:

| Column          | What it holds                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| `source_id`     | The source record's id.                                                                                           |
| `source_sha256` | The exact version of the file the row was read from.                                                              |
| `locator`       | Where in the file, as now: `sheet Middlesex, row 41, column H`, `pdf page 22, FCOA 13-299`, `table B25033, 004E`. |
| `method`        | How it was read: `parsed` (the default), `ocr:tesseract-4.1.1-200dpi`, or `derived`.                              |
| `derived_from`  | For `derived` rows only: the rows it was worked out from, and how (e.g. by-service minus general budget).         |

A derived figure, such as grant-funded appropriations (worked out as by-service appropriations minus the general budget), has no locator of its own. The site shows its inputs' sources and the calculation instead.

### Distinctions the tables keep

These come from what the download session found, and the site must not lose them:

- **Basis.** The User-Friendly Budget database reports several bases (realized, anticipated, general budget; two for appropriations). Rows keep their `basis`, and figures on different bases are never added.
- **Period.** A period is a structured value, not a year alone: a calendar year, a state fiscal year (July to June: Woodbridge and North Brunswick budget this way), a school year, or a Census five-year period. PILOT billings in the budget database are for the year before the budget's.
- **Published, then flagged.** Figures are kept as published, even when the source is known to be wrong, and the problem is recorded as a known issue (below). For example, Metuchen's 2024 entry in the budget database gives its three-year average valuation as $6.9 million; its debt statement gives $3.1 billion.

### Size

- **Tables small enough for git** (each file under about 25 MB, partitioned by year where needed) live in the data repository, so a pull request shows which rows changed.
- **Larger tables** (school outcomes, budget lines for all towns, MOD-IV totals) are written to R2 as compressed files under `tables/<table>/<partition>/<sha256>.csv.gz`. The repository holds an index of them: hash, row count, and the commit of the pipeline that produced them. Rerunning the pipeline replaces the index entry; the old file stays until it is cleaned up.
- **OCR text** goes to R2 under `derived/ocr/<source sha256>/<tool and settings>/`, page by page, so no page is read twice. Reading Tier 3's 189 scanned documents takes hours, and the result depends only on the file and the settings.

### Gaps and known issues

The download session's gaps log and its list of source oddities become data, so the site can show them next to the figures they affect:

- **`gaps/`**: one record per gap: what is missing, for which towns and years, where it was looked for, why it could not be obtained (blocked site, not published, scanned and unreadable, not attempted), and how it could be.
- **`known-issues/`**: one record per known problem in a source: the rows it affects, what is wrong, whether it is resolved, and what to use instead.

### Checks

The data repository's check command runs the download session's checks (`30_checks.py`, `34_spot_checks.py`) and adds:

- **Every row has a source:** its `source_id` exists, and that record lists its `source_sha256`. Derived rows name inputs that exist.
- **Every listed version is stored** in R2. GitHub Actions does this with a read-only R2 token saved as a repository secret.
- **Every table matches its schema** (Pydantic, the Python counterpart of the site's Zod schemas).

The fetch session runs the checks before every pull request, and GitHub Actions runs them on every pull request. A new difference fails the check unless a known issue records it.

## Recipes: making fetches repeatable

A recipe is everything needed to get and read one series of sources. The download session's `methodology.md` is, in effect, a first set of recipes in one file. It is split by source into `recipes/`, one Markdown file per series beside the script that runs it.

**Each `recipes/<publisher>/<series>.md` says:**

- **What it gets,** which tables it feeds, and the script that runs it.
- **Where:** the landing page, the address pattern (e.g. Taxation's folder name is spelled `absractratables`), and quirks by year.
- **When:** the time of year new files appear, so a session checks only when one is due.
- **How to read it:** sheets, columns, form codes, and the traps found so far (e.g. DLGS abstracts store the equalization ratio as a fraction in some cells and a percent in others).
- **How to check a run,** and the failures seen.
- **Last checked:** the date it last worked, and what changed.

**Each script:**

- takes the year and scope (`--year 2025 --county middlesex`);
- asks the server whether the file has changed since the version on record (by ETag or date), and stops if it has not;
- otherwise downloads, hashes and uploads the file, and adds a version to the source record;
- keeps extraction as a separate step, so a parsing fix never needs a new download;
- stays resumable, as the download session's scripts are, so a session cut off mid-run picks up where it stopped.

**Town recipes,** `recipes/towns/<town>.md`, hold what each town needs: its website's real address (Madison's is `rosenet.org`, New Providence's `newprov.us`), the pages to start a crawl from, where it posts each kind of document, which years are missing and why, and whether its site can be read by script. The download session's crawler configuration (`TOWNS` in `40_tier2_town_docs.py`) and link lists are the starting point.

**Fetching politely,** as the download session does now, with one change:

- **Respect blocks.** A bot-challenge page or an HTTP 403 means stop, record a gap, and ask a person. Never drive a browser or rotate identities to get past one.
- **Slow down for rate limits.** HTTP 429 is not a block: the town recipe records the pace the server accepts (Chatham Borough: 12 files, then a minute's pause).
- **Identify honestly.** Use one fixed User-Agent that names the project and links to its repository, rather than one that imitates a browser. It contains no personal details.

The data repository also holds Claude Code skills for its routine jobs, in `.claude/skills/`:

- `collect-town`: everything needed for one town and year;
- `refresh-source`: run a recipe for a new year;
- `ocr-documents`: the OCR steps, with their checks;
- `register-saved-files`: take in files a person saved;
- `reorganize-staging`: the move described below, for the files in use now, and later for each file a table first uses.

## Files a person saves

Some documents only a person can get: sites that block scripts, documents behind JavaScript lists or on Google Drive and Dropbox, EMMA bond filings, and public records requests. The route:

1. The fetch session opens an issue listing what is needed, with the page addresses (for Highland Park, its 56 links are already harvested).
2. The person saves the files and uploads them to `munibudget-staging` under `saved/<issue number>/`. This works from the R2 page of the Cloudflare dashboard, in a browser.
3. The fetch session registers them with `origin: saved` (or `request`) and the page they came from, then reads them as usual.

## The sessions

### The fetch session

A Claude Code cloud session working in `acjay/munibudget-data`, in its own cloud environment (below). Its jobs:

- take requests from the repository's issues, collect and process the data, and open a pull request for each;
- keep the recipes current: a fetch that teaches it something updates the recipe in the same pull request;
- do the one-time reorganization of staging, then move each remaining file across when a table first uses it.

### The site session

This repository's session. Its jobs, for data:

- **ask for data by opening an issue** on `acjay/munibudget-data`, saying which figures and why;
- **review the fetch session's pull requests,** using the checks' results and spot-checking figures against the stored files;
- **check the Update data pull request** after data merges, and change the code when the new data needs it.

### How they talk

- **Issues and pull requests are the record.** Anything that should outlast a session goes there.
- **Direct messages for speed.** Both are Claude Code cloud sessions under the user's account, so either can send the other a message ("the Edison pull request is ready"). A message points to an issue or pull request; it does not replace one.
- **The user merges** pull requests in both repositories. Neither session merges.

## The fetch session's cloud environment

A separate environment from this repository's, because it reaches government and town websites and writes to R2.

- **Network:** state agencies (nj.gov, state.nj.us), the Census Bureau (census.gov), counties, and each town's own site. Town sites are on many unrelated domains, and the list grows with every town, so unrestricted network access is simplest. The alternative is a list of hosts that grows with each town. The user chooses.
- **Tools,** installed by the environment's setup script: Python with pandas, openpyxl, xlrd, msoffcrypto-tool and Pillow; poppler (`pdftotext`, `pdftoppm`); Tesseract with English and orientation data; rclone or Wrangler, whichever the upload route below needs.
- **R2 access:** a Cloudflare API token that can read and write the two buckets and nothing else, saved as a network secret on the environment, so it never appears in a repository, a chat or a file in the container. The account ID is an ordinary environment variable.
- **Uploads:** the token works for Cloudflare's REST API, which Wrangler's `r2 object` commands use, but those may be limited to about 300 MB per file (to verify), and MOD-IV tax lists come close. R2's S3-compatible API has no such limit, but needs keys inside the container, which this plan avoids. If the limit bites, the fix is a small upload Worker bound to the bucket: it accepts uploads authenticated by the same token, splits large files into parts, computes each file's SHA-256 as it streams, and refuses a file whose hash does not match its key. The first upload test decides whether it is needed.
- **Disk:** a cloud session's disk allowance is far smaller than 21 GB. Work in batches: fetch a batch, process and upload it, delete it from the container, take the next.
- **Time:** a cloud session is not limited to three minutes a command, as the download session's computer was, but runs can still be interrupted, so scripts stay resumable.

## The site's side

These are changes to this repository, made once the data repository exists.

- **A pinned commit, as fakestory pins its story.** `data.lock.json` names the data-repository commit that the site is built from, and `npm run data` downloads the data at that commit and builds the site's data files from it. The towns' files and the source records come from R2, through the data repository's gateway, in the versions that the commit's `site-files/index.json` and `source-files/index.json` list by hash; the list of municipalities and the boundaries come from the repository itself. Neither the data nor those files are in git here. New data is a pull request that moves the pin, with a preview build; merging it publishes the data, and reverting it brings the old data back. The **Update data** workflow opens that pull request, nightly or when run by hand from the Actions tab, and keeps the same one up to date. Closing it declines the data until it changes again. It differs from fakestory in four ways:
  - **It warns of what the site's code does not know.** A school account or special district with no category of its own is counted as "other" and listed; only a town whose file has an error is left out.
  - **The description lists the figures that change,** by town, before and after (`npm run data:changes`), because the data repository's own diffs are too long to compare by eye.
  - **A build with no data fails.** There is no invented stand-in, because the site must never show a figure that is not real.
  - **No token,** because the data repository is public, and so are the files that the site reads from R2.
  - **New data can need new code,** for example when a field is renamed. The pull request then shows the error instead of the figures, and its build fails. The site session changes the code on another branch, and moves the pin there too.
- **Sources as records, not text.** The drawer's "About this number" tab lists each source with its title and publisher, where in the file to look, and two links: **Original** (`originalUrl`) and **Copy we used** (`/source/<sha256>.<extension>`). OCR figures say so; derived figures show their calculation.
- **Serving the copies.** The site's Worker gets a read-only binding to `munibudget-data` and a small script that serves `/source/<sha256>.<extension>` with caching that never expires, since a hash's contents never change. The bucket stays private.
- **Coverage shown, not hidden.** Statewide tables cover all 564 towns, while town documents exist for some. The site can offer every town for the statewide figures, and must say which figures a town lacks and why, from the gaps records.
- **Caveats from known issues** appear in the drawer beside the figures they affect, as the town-budget caveat does now.
- **The build refuses rows without a source,** so nothing untraceable reaches the page.

The download session's reports also list traps in comparing towns, which belong in the site's design rather than the pipeline: nominal tax rates are meaningless across towns because assessment levels differ (equalization ratios run from about 19% to 116% among the towns collected so far); revaluations make a town's measured value jump; fire and other special districts are levied separately; regional school districts split their levy by shares; Woodbridge budgets on a different year; utility debt is deducted from net debt.

## Getting there

Steps in order, with who does each.

1. **The user** creates:
   - the repository `acjay/munibudget-data` (the site session can show a form for it);
   - the R2 buckets `munibudget-staging` and `munibudget-data`;
   - an R2 key that can write `munibudget-staging` only, for the download session on their computer;
   - a Cloudflare API token that can read and write both buckets, for the fetch session.
2. **The download session** pushes its repository to `acjay/munibudget-data` and copies its files to staging (instructions below). Starting from its repository keeps the pipeline's history.
3. **The user** creates the fetch session's cloud environment, and saves the API token in it when the session asks.
4. **The site session** starts the fetch session in that environment and opens the first issues on the data repository.
5. **The fetch session,** each in its own pull request:
   1. reorganizes staging into `munibudget-data` (below);
   2. converts `source_file` paths to source records, and adds `method` and `derived_from`;
   3. splits `methodology.md` into recipes, and the gaps log and source oddities into records;
   4. adds the schemas and the new checks, and GitHub Actions to run them;
   5. moves the large tables and OCR text to R2.
6. **The site session** adds the pin, the source links and the copy-serving Worker to the site, in pull requests here.
7. **The staging bucket stays.** `munibudget-staging` is not deleted once the reorganization is done, because it still has two uses:
   - **Files that no table uses yet** stay there under `2026-12/`, which must not be deleted. The fetch session moves each one to `munibudget-data` when a table first uses it. [munibudget-data issue 4](https://github.com/acjay/munibudget-data/issues/4) lists them.
   - **Files a person saves** still arrive there, under `saved/<issue number>/` (see "Files a person saves").
8. **Then the queue,** one issue each, in an order the user sets. The download session's open items are a starting list: OCR of Tier 1's and Tier 3's scanned files, the files people must save (Highland Park first), Tier 4, and the items it lists as not started (fire district and county budgets, PILOT lists, who provides police, fire and other services, park restrooms).

### Reorganizing staging

For each file in the staging manifest, the fetch session:

1. checks the file's hash against the manifest;
2. **downloads it again from its original address,** where there is one, which also tests the recipe:
   - same hash: one version, `origin: fetched`;
   - different hash (the agency changed the file): two versions, the staged one with the download session's date;
   - not found, or blocked: the staged version only, and `originalUnavailable` where it is gone;
3. uploads each new version to `munibudget-data` and writes the source record.

Files that nothing uses yet are listed on an issue, with their sizes, and stay in staging. The user decided on 2026-12-26 to keep them all ([munibudget-data issue 4](https://github.com/acjay/munibudget-data/issues/4)). When a table first uses one, the fetch session takes it through the same three steps. Files the manifest cannot place (no address recorded) are listed too, never guessed.

## Instructions for the download session

This section is for the Claude Code session on the user's computer that built `nj-municipal-finance`. Hand it this section as is.

> Move your work to the cloud, so that a cloud session can carry it on. Do not delete anything on this computer until the user confirms both copies are complete.
>
> 1. **Push your repository** (scripts, docs, and the tables git already tracks) to `acjay/munibudget-data`, which the user has created and which is empty. First check that nothing in it is a key, a token, or a personal detail, and that `data/raw/` and other large files stay out, as `.gitignore` already arranges. Report what you pushed.
> 2. **Bring the manifest up to date.** Every file under `data/raw/` should have a row in `data/raw/manifest.csv`, including files registered by hand. Add a column `found_on` from your `_links.tsv` lists where you have it. List any file without a row, rather than inventing its address.
> 3. **Copy with rclone** to the R2 bucket `munibudget-staging`, using the key the user gives you, which can write to this bucket only. Keep the key on this computer: not in any repository, committed file, or message.
>    ```bash
>    rclone copy data/raw     r2:munibudget-staging/2026-12/raw     --checksum --progress
>    rclone copy data/tidy    r2:munibudget-staging/2026-12/tidy    --checksum --progress
>    rclone copy data/interim r2:munibudget-staging/2026-12/interim --checksum --progress
>    ```
>    `data/interim` holds the OCR page texts, which took hours to produce.
> 4. **Check the copy:** `rclone check <folder> r2:munibudget-staging/2026-12/<folder> --one-way` for each of the three should report no differences. Report the output, the number of files and the total size of each to the user.

## Open questions

- **Should `acjay/munibudget-data` be public?** Its contents are public records, and a public repository lets readers check the work. The plan works either way.
- **Network for the fetch environment:** unrestricted, or a list of hosts that grows with each town.
- **The upload route** for files over the API's limit, once a first test shows whether there are any.
- **The order of the queue** after the move: more OCR, files people must save, or Tier 4.
