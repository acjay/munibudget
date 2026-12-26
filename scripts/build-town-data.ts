/**
 * Builds the site's data files from the snapshot of the data repository in `data/snapshot/` (see
 * `scripts/pull-snapshot.ts`, which updates it):
 *
 * - `src/data/towns.json`, the figures the site shows for each town, sorted by name;
 * - `src/data/municipalities.json`, every municipality in the state, for the town chooser;
 * - `src/data/sources.json`, the sources that the figures cite.
 *
 * Run it with `npm run data`. Fails, writing nothing, if the snapshot does not match what the site
 * expects, or if a figure cites a source that is not described.
 */

import { writeFileSync } from 'node:fs';

import { directoryFromSnapshot, sourceIdsIn, sourcesFromRecords, townsFromSnapshot } from '../src/data/snapshot.ts';
import { MUNICIPALITY_LIST } from '../src/metrics/metrics.ts';
import { readJson, readSnapshotFiles, readSourceRecords, SNAPSHOT_FOLDER } from './snapshot-files.ts';

const files = readSnapshotFiles(SNAPSHOT_FOLDER);
const towns = townsFromSnapshot(files);
const directory = directoryFromSnapshot(files.municipalitiesCsv, readJson('data/municipality-name-corrections.json'));
const sourceIds = sourceIdsIn([towns, MUNICIPALITY_LIST]);
const sources = sourcesFromRecords(
  sourceIds,
  readSourceRecords(SNAPSHOT_FOLDER, sourceIds),
  readJson('data/unrecorded-sources.json'),
);

for (const [path, contents] of Object.entries({
  'src/data/towns.json': towns,
  'src/data/municipalities.json': directory,
  'src/data/sources.json': sources,
})) {
  writeFileSync(path, `${JSON.stringify(contents, null, 2)}\n`);
  console.log(`Wrote ${contents.length} entries to ${path}.`);
}
