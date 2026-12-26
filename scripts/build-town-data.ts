/**
 * Builds the site's town data: reads the collected file (`data/collected/tier1-2025.json`) and the
 * towns' land areas (`data/collected/land-area-2024.json`), turns each town into the figures the site shows (see `src/data/collected.ts`), and writes them to
 * `src/data/towns.json`, sorted by name. Run it with `npm run data` after the collected file changes.
 *
 * Fails, writing nothing, if the collected file does not match what the site expects.
 */

import { readFileSync, writeFileSync } from 'node:fs';

import { townFactsFromCollected } from '../src/data/collected.ts';

const COLLECTED_FILE = 'data/collected/tier1-2025.json';
const LAND_AREA_FILE = 'data/collected/land-area-2024.json';
const SITE_FILE = 'src/data/towns.json';

const towns = townFactsFromCollected(
  JSON.parse(readFileSync(COLLECTED_FILE, 'utf8')),
  JSON.parse(readFileSync(LAND_AREA_FILE, 'utf8')),
);
towns.sort((first, second) => first.place.localeCompare(second.place));
writeFileSync(SITE_FILE, `${JSON.stringify(towns, null, 2)}\n`);
console.log(`Wrote ${towns.length} towns to ${SITE_FILE}.`);
