/**
 * Builds the site's data files, `towns.json`, `municipalities.json`, `sources.json` and `boundaries.json` in `src/data/`, from
 * the data at the pinned commit of the data repository (see `scripts/data-pin.ts`), and a file of budget lines for each
 * town in `src/data/budget-lines/`. None of them is in git.
 *
 * Run it with `npm run data`. The build, the development server, the type check and the tests all run it
 * first. It keeps the downloaded data in `data/pulled/`, and downloads it again only when the pin changes.
 *
 * Fails, so that the build does too, if the data cannot be downloaded or does not have what the site needs.
 * A town whose own file has an error is left out instead, with a warning. A school account or special district
 * that the code does not know is counted as "other", also with a warning.
 *
 * There is no stand-in data to fall back on, because the site must never show a figure that is not real.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildTownMap } from './build-boundaries.ts';
import { fetchData, readPin } from './data-pin.ts';
import { buildSiteData } from './pulled-data.ts';

const PULLED_FOLDER = 'data/pulled';

/** Where each town's budget lines go, in a file named for the town's key (see `src/data/budgetLines.ts`). */
const BUDGET_LINES_FOLDER = 'src/data/budget-lines';

/** Where the pulled data has every municipality's shape. */
const BOUNDARIES_FILE = join(PULLED_FOLDER, 'data/boundaries/municipalities.geojson');

/** Written once a download is complete: the commit that the folder holds. */
const COMMIT_FILE = join(PULLED_FOLDER, '.commit');

const pin = readPin();
const isPulled = existsSync(COMMIT_FILE) && readFileSync(COMMIT_FILE, 'utf8').trim() === pin.commit;
if (!isPulled) {
  rmSync(PULLED_FOLDER, { recursive: true, force: true });
  await fetchData(pin, PULLED_FOLDER);
  writeFileSync(COMMIT_FILE, `${pin.commit}\n`);
}

const { data, budgetLines, leftOut, unknown } = buildSiteData(PULLED_FOLDER);
for (const [name, contents] of Object.entries(data)) {
  writeFileSync(`src/data/${name}.json`, `${JSON.stringify(contents, null, 2)}\n`);
}

// A town that is no longer on the site must not leave its file behind.
rmSync(BUDGET_LINES_FOLDER, { recursive: true, force: true });
mkdirSync(BUDGET_LINES_FOLDER);
for (const [key, lines] of Object.entries(budgetLines)) {
  writeFileSync(join(BUDGET_LINES_FOLDER, `${key}.json`), JSON.stringify(lines));
}

// The map is one long line, as nobody reads it.
const townMap = buildTownMap(JSON.parse(readFileSync(BOUNDARIES_FILE, 'utf8')), data.municipalities);
writeFileSync('src/data/boundaries.json', JSON.stringify(townMap));

for (const { name, reason } of leftOut) {
  console.warn(`Left out ${name}, because its file has an error: ${reason}`);
}

for (const { name, item } of unknown) {
  console.warn(`Counted a ${item.kind} of ${name} as "other", because the site does not know it: ${item.name}`);
}

console.log(`Built the site's data: ${data.towns.length} towns, from ${pin.repository}@${pin.commit.slice(0, 7)}.`);
