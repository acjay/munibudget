# Data pipeline: storing, sourcing and refreshing the data

> 🤖 **Agent-written.** This document was written by an AI agent.

This is the plan for how munibudget's data is collected, stored and traced to its sources as the project grows past its first six towns. It is a design: nothing in it is built yet, except where it says so.

It replaces the hand-offs used so far, where a session on the user's computer downloaded files and the user passed summary files to this repository's session in the chat. [`data-collection.md`](data-collection.md) still describes _what_ to collect: the sources, the town tiers and the checks. This document describes _where it goes and how it moves_.

## Goals

1. **Every figure on the site is traceable.** A reader can open the exact file a figure came from, both at the government site that published it and as a copy kept by the project, and can see where in the file to look.
2. **All data lives in the cloud,** not on anyone's computer: original files in Cloudflare R2, extracted figures in a git repository.
3. **Fetches are repeatable.** How to get each source, and what was learned getting it, is written down, so the next year's file, or the next town, costs little.
4. **Two Claude Code cloud sessions share the work** through GitHub, with a durable record of what was asked and what was done: a _fetch session_ that collects data, and a _site session_ (this repository's) that builds the site.

## Overview

```
 government sites ──fetch──▶  fetch session  ──upload──▶  R2: munibudget-data   (original files, by content)
                                   │                            ▲
                                   │ pull request               │ served at /source/<hash>
                                   ▼                            │
                         repo: acjay/munibudget-data  ──snapshot──▶  repo: acjay/munibudget (site)
                         (source records, figures,                      (site session)
                          recipes, checks)
```

The data moves in three layers:

1. **Original files,** unchanged, in the R2 bucket `munibudget-data`. Each is stored under the SHA-256 hash of its contents, so a file is never stored twice, and a stored copy provably matches the one a figure was read from.
2. **Source records, figures and recipes,** as small text files in the git repository `acjay/munibudget-data`. Every change arrives as a pull request whose checks must pass.
3. **The site's data,** a snapshot built from layer 2 and committed to this repository, as `src/data/towns.json` is today.

## Where things live

| What                                   | Where                                      | Written by                    | Lifetime                |
| -------------------------------------- | ------------------------------------------ | ----------------------------- | ----------------------- |
| Files from the first download session  | R2 bucket `munibudget-staging`             | the download session          | until reorganized       |
| Original files, as the site cites them | R2 bucket `munibudget-data`, `files/`      | the fetch session             | permanent               |
| Source records                         | `acjay/munibudget-data`, `sources/`        | the fetch session             | permanent, versioned    |
| Figures                                | `acjay/munibudget-data`, `figures/`        | the fetch session             | permanent, versioned    |
| Recipes (how to fetch each source)     | `acjay/munibudget-data`, `recipes/`        | the fetch session             | kept current            |
| Requests for data, and questions       | GitHub issues on `acjay/munibudget-data`   | the site session, or the user | closed when done        |
| The site's data snapshot               | `acjay/munibudget`, `data/snapshot/` (new) | the site session              | replaced on each update |

## Layer 1: original files in R2

- **Key:** `files/<sha256>.<extension>`, e.g. `files/9f2c…e1.pdf`. The extension is for people; the hash is what identifies the file.
- **Metadata on each object:** its media type. Everything else about the file is in its source record, so R2 holds no facts that git does not.
- **Never overwritten or deleted.** When an agency republishes a file with changes, the new file gets a new hash and a new key, and both versions stay.
- **Only cited or recipe-needed files.** A file is uploaded when a source record lists it. Downloads that turn out not to be needed are not kept here.

## Layer 2: the data repository

### Source records

One JSON file per source, at `sources/<publisher>/<series>/<year>/<scope>.json`, e.g. `sources/nj-taxation/abstract-of-ratables/2024/middlesex.json`. The path is the source's id.

```json
{
  "id": "nj-taxation/abstract-of-ratables/2024/middlesex",
  "title": "2024 Abstract of Ratables, Middlesex County",
  "publisher": "New Jersey Division of Taxation",
  "covers": { "year": 2024, "towns": "county:12" },
  "originalUrl": "https://www.nj.gov/treasury/taxation/…/2024Middlesex.xlsx",
  "foundAt": "https://www.nj.gov/treasury/taxation/…/abstract.shtml",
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

- **`originalUrl`** is the file itself; **`foundAt`** is the page that links to it, which is often more stable and is where to look when the file moves.
- **`origin`** says how a version was obtained: `fetched` (downloaded from `originalUrl`), `staged` (from the first download session, not yet confirmed against the original) or `request` (a public records request, with no public URL).
- **A source that is no longer online** keeps its record, with `"originalUnavailable": "<date checked>"`. The copy in R2 is then the only public one, which is part of why the project keeps copies.

### Figures

Figures are grouped in tables, one CSV file per table, town and year: `figures/<county>/<town>/<year>/<table>.csv`, e.g. `figures/middlesex/metuchen/2025/levy.csv`. Figures from a statewide file are written into every town's table by the same script.

Every table has these columns, whatever else it has:

| Column          | What it holds                                                                             |
| --------------- | ----------------------------------------------------------------------------------------- |
| `source_id`     | The source record's id.                                                                   |
| `source_sha256` | The exact version of the file the figure was read from.                                   |
| `locator`       | Where in the file: `page 12`, `sheet Middlesex, cell H41`, `table B25033, variable 004E`. |
| `note`          | Optional: anything a reader of the figure should know.                                    |

The tables' own columns, and the allowed values for things like budget categories, are declared once in `schema/` as Zod schemas, which the checks and the site's build both use. The tables start as the ones in the current collected file: tax base by class, levy split, budget revenues and appropriations by line, school budget by line, Census tables, debt, and condominiums.

CSV keeps each figure on its own line, so a pull request shows exactly which figures changed.

### Checks

`npm run check` in the data repository, run by the fetch session before every pull request and by GitHub Actions on every pull request:

- **Every file matches its schema,** with errors that name the file, row and column.
- **Every figure has a source:** its `source_id` exists, and that record lists its `source_sha256`.
- **Every listed version is stored:** each `sha256` in a source record has an object in R2. GitHub Actions does this with a read-only R2 token saved as a repository secret.
- **The accounting checks** from [`data-collection.md`](data-collection.md): budget lines add up to their printed totals, levies match rate times value, and so on. A failed check stops the pull request, unless the table records it as a known discrepancy in the source, with a note.

## Recipes: making fetches repeatable

A recipe is the written knowledge of how to get one series of sources. Each lives in `recipes/`, as a Markdown file and, where the fetch can be scripted, a script beside it.

**`recipes/<publisher>/<series>.md` says:**

- **What it gets,** and which tables it feeds.
- **Where:** the landing page, the file's address pattern (e.g. `…/{year}{County}.xlsx`), and any quirks, such as a year whose file was named differently.
- **When:** the time of year new files appear, e.g. "Abstracts of Ratables: around March for the current tax year". This lets a session check for new files only when they are due.
- **How to read it:** which sheet, page or table holds what, and the traps found so far.
- **Last checked:** the date the recipe last worked, and what changed.

**`recipes/<publisher>/<series>.ts`,** where the source can be fetched without a person reading a web page:

- Takes the year and the scope (`--year 2025 --county middlesex`).
- **Asks the server whether the file has changed** since the last version recorded (`If-None-Match` with the stored ETag, or `If-Modified-Since`), and stops if it has not.
- Otherwise downloads the file, hashes it, uploads it to R2 if its hash is new, and adds a version to the source record.
- Extracting figures is a separate step (`npm run extract -- <recipe>`), so a parsing fix never needs a new download.

**Town recipes,** in `recipes/towns/<town>.md`, cover what each town publishes itself (budgets, audits, debt statements): where on its website each document is, how its files are named, and whom to ask when a document is not online. Town documents are the slowest part of collecting, so writing down where they were found pays off the next year.

The data repository also holds Claude Code skills for its routine jobs, in `.claude/skills/`: `collect-town` (everything needed for one town and year), `refresh-source` (run a recipe for a new year) and `reorganize-staging` (the one-time job below). A session follows a skill rather than working the job out again.

## The sessions

### The fetch session

A Claude Code cloud session working in `acjay/munibudget-data`, in its own cloud environment (see below). Its jobs:

- Take requests from the repository's issues, collect the data, and open a pull request for each.
- Keep the recipes current: every fetch that teaches it something updates the recipe in the same pull request.
- Do the one-time reorganization of the staging bucket.

### The site session

This repository's session. Its jobs, for data:

- **Ask for data by opening an issue** on `acjay/munibudget-data`, e.g. "Collect Cranford 2025" or "Need school budget lines for Edison 2024–25", saying which figures and why.
- **Review the fetch session's pull requests,** using the checks' results and spot-checking figures against the stored files.
- **Update the site's snapshot** after data merges, in a pull request here.

### How they talk

- **Issues and pull requests are the record.** Anything that should outlast a session goes there: a request, a question about a figure, a decision about a source.
- **Direct messages for speed.** Both are Claude Code cloud sessions under the user's account, so either can send the other a message, e.g. "the Edison pull request is ready" or "issue 12 needs an answer from you". A message points to an issue or pull request; it does not replace one.
- **The user merges** pull requests in both repositories, as now. Neither session merges.

## The fetch session's cloud environment

A separate environment from this repository's, because it needs to reach government and town websites, and to write to R2.

- **Network:** state agencies (nj.gov, state.nj.us), the Census Bureau (census.gov), the county, and each town's own website. Town sites are on many unrelated domains, and the list grows with every town, so an environment with unrestricted network access is simplest. The alternative is a list of hosts that grows with each town. Either is a setting the user chooses.
- **R2 access:** a Cloudflare API token that can read and write the two R2 buckets and nothing else, saved as a network secret on the environment, so it never appears in a repository, a chat or a file in the container. Wrangler's `r2 object get` and `r2 object put` commands use the Cloudflare API with such a token (to verify: that they work through the environment's secret, and their size limit per object, which may be around 300 MB).
- **The account ID** (`CLOUDFLARE_ACCOUNT_ID`) as an ordinary environment variable; it is not a secret.
- **Disk:** a cloud session has a fixed disk allowance, much smaller than 21 GB. The reorganization works in batches: download a batch from staging, process and upload it, delete it from the container, then take the next.

## The site's side

These are changes to this repository, made after the data repository exists.

- **A pinned snapshot.** `npm run data:pull` copies the data repository's figures and source records, at a commit named in `data/snapshot/VERSION`, into `data/snapshot/`, and `npm run data` builds `src/data/towns.json` from it, as it does now from the collected file. Each data update is a pull request here showing exactly what changed on the site. The Cloudflare build reads only this repository, so the data repository can stay private.
- **Sources as records, not text.** A metric's sources become source ids with locators. The drawer's "About this number" tab lists each one with its title and publisher, where in the file to look, and two links:
  - **Original:** `originalUrl`.
  - **Copy we used:** `/source/<sha256>.<extension>` on the site.
- **Serving the copies.** The site's Worker gets a read-only binding to the `munibudget-data` bucket, and a small script that serves `/source/<sha256>.<extension>` from it, with caching headers that never expire, since a hash's contents never change. Everything else stays static files. This keeps the bucket private: no public bucket address to manage, and the site controls what is served.
- **The build refuses figures without a source,** as the data repository's checks do, so nothing untraceable reaches the page.

## Getting there

Steps in order, with who does each.

1. **The user** creates:
   - the repository `acjay/munibudget-data` (the site session can show a form for it);
   - the R2 buckets `munibudget-staging` and `munibudget-data`;
   - an R2 key that can write `munibudget-staging` only, for the download session on their computer;
   - a Cloudflare API token that can read and write both buckets, for the fetch session.
2. **The download session** copies its files to staging, with a manifest (instructions below).
3. **The user** creates the fetch session's cloud environment, and saves the API token in it when the session asks for it.
4. **The site session** sets up the data repository in a first pull request: its `CLAUDE.md`, the schemas, the checks, the skills, and empty `sources/`, `figures/` and `recipes/`. It then starts the fetch session in the new environment and opens the first issue: reorganize staging.
5. **The fetch session** reorganizes staging (below), then converts the six towns already collected, in pull requests.
6. **The site session** adds the snapshot, the source links and the copy-serving Worker to the site, in pull requests here.
7. **The user** deletes the staging bucket once the reorganization is confirmed.
8. **Then new towns,** one issue each, in the tier order of [`data-collection.md`](data-collection.md).

### Reorganizing staging

For each file in the staging manifest, the fetch session:

1. Checks the file's hash against the manifest.
2. **Downloads it again from its original address,** where there is one:
   - same hash: one version, `origin: fetched`;
   - different hash (the agency changed the file): two versions, the staged one with the download session's date;
   - not found: the staged version only, and the record marked `originalUnavailable`.
3. Uploads each new version to `munibudget-data` and writes the source record.
4. Writes or updates the recipe for the file's series, starting from the download session's own scripts and notes, which are in staging too. Downloading again tests each recipe once, on real files.

Files that no figure cites are listed in a report on the issue, with their sizes, and the user decides which to keep. The download session's free-text sources ("MOD-IV 2024 tax list", "Taxation AvgTax2024.pdf") are matched to source records; any it cannot match with confidence are listed for the user rather than guessed.

## Instructions for the download session

This section is for the Claude Code session on the user's computer that downloaded the first 21 GB. Hand it this section as is.

> Copy everything you downloaded and made for munibudget to the R2 bucket `munibudget-staging`, so that a cloud session can reorganize it. Do not delete anything on this computer until the user confirms the copy is complete.
>
> 1. **Write a manifest** at the top of your data folder, `staging-manifest.csv`, with one row per downloaded file: `path` (relative to the data folder), `original_url` (the file's own address; blank if unknown), `found_at` (the page that linked to it; blank if unknown), `retrieved_at` (ISO date and time), `sha256`, `bytes`, `notes`. Work out `sha256` and `bytes` from the files, not from memory. Where you no longer know a file's address, leave it blank and say in `notes` how you got it.
> 2. **Write `staging-notes.md`:** for each source you used, how you found it and fetched it, what you had to work around, and anything you would do differently. Include your scripts. This becomes the starting point for the recipes, so be specific.
> 3. **Copy with rclone,** using the R2 key the user gives you, which can write to this bucket only. Keep the key on this computer: not in any repository, file you commit, or message.
>    ```bash
>    rclone copy <data-folder> r2:munibudget-staging/2026-12 --progress --checksum
>    ```
>    `2026-12` is a prefix for this copy, so a later copy cannot collide with it.
> 4. **Check the copy:** `rclone check <data-folder> r2:munibudget-staging/2026-12 --one-way` should report no differences. Report its output, the number of files and the total size to the user.

## Open questions

- **Should `acjay/munibudget-data` be public?** Its contents are public records, and a public repository lets readers check the work. The plan works either way, since the site's build reads only its own snapshot.
- **Which downloads to keep** that no figure cites yet. Keeping some, such as statewide files for towns in later tiers, saves fetching them again; keeping all costs storage. The report from the reorganization will show what they are.
- **Network for the fetch environment:** unrestricted, or a list of hosts that grows with each town.
- **Large files:** if some files are over the API's limit per object, they need another upload route. The reorganization will find out whether there are any.
