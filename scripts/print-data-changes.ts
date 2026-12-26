/**
 * Prints what changes on the site between the data that an earlier commit pins and the data pinned now, as
 * Markdown for a pull request's description. Run it with `npm run --silent data:changes`, which compares
 * with `origin/main`, or name another commit after `--`.
 *
 * It builds both versions with the code as it is now, so that a change to the code does not show as a change
 * to the data. Fails if the earlier commit has no pin, or if this code cannot read its data.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describeChanges } from './data-changes.ts';
import { fetchData, parsePin, PIN_FILE, readPin, type DataPin } from './data-pin.ts';
import { buildSiteData, type SiteData } from './pulled-data.ts';

/** The site's data as the pinned commit gives it. */
function siteDataAt(pin: DataPin): SiteData {
  const folder = mkdtempSync(join(tmpdir(), 'munibudget-data-'));
  try {
    fetchData(pin, folder);

    return buildSiteData(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const base = process.argv[2] ?? 'origin/main';
const before = parsePin(execFileSync('git', ['show', `${base}:${PIN_FILE}`], { encoding: 'utf8' }));
const after = readPin();

console.log(describeChanges(siteDataAt(before), siteDataAt(after)));
console.log(
  `\n[All the changes in the data repository](https://github.com/${after.repository}/compare/${before.commit}...${after.commit})`,
);
