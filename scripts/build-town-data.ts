/**
 * Builds the site's data files:
 *
 * - `src/data/towns.json`, the figures the site shows for each town, sorted by name. It reads the
 *   collected file (`data/collected/tier1-2025.json`) and the towns' land areas
 *   (`data/collected/land-area-2024.json`); see `src/data/collected.ts`.
 * - `src/data/municipalities.json`, every municipality in the state, for the town chooser. It reads
 *   `data/collected/municipalities.json`; see `src/data/municipalityDirectory.ts`.
 *
 * Run it with `npm run data` after a collected file changes. Fails, writing nothing, if a collected
 * file does not match what the site expects.
 */

import { readFileSync, writeFileSync } from 'node:fs';

import { townFactsFromCollected } from '../src/data/collected.ts';
import { directoryFromCollected } from '../src/data/municipalityDirectory.ts';

const COLLECTED_FILE = 'data/collected/tier1-2025.json';
const LAND_AREA_FILE = 'data/collected/land-area-2024.json';
const MUNICIPALITIES_FILE = 'data/collected/municipalities.json';
const SITE_FILE = 'src/data/towns.json';
const SITE_DIRECTORY_FILE = 'src/data/municipalities.json';

const towns = townFactsFromCollected(
  JSON.parse(readFileSync(COLLECTED_FILE, 'utf8')),
  JSON.parse(readFileSync(LAND_AREA_FILE, 'utf8')),
);
towns.sort((first, second) => first.place.localeCompare(second.place));
const directory = directoryFromCollected(JSON.parse(readFileSync(MUNICIPALITIES_FILE, 'utf8')));

writeFileSync(SITE_FILE, `${JSON.stringify(towns, null, 2)}\n`);
writeFileSync(SITE_DIRECTORY_FILE, `${JSON.stringify(directory, null, 2)}\n`);
console.log(`Wrote ${towns.length} towns to ${SITE_FILE}, and ${directory.length} to ${SITE_DIRECTORY_FILE}.`);
