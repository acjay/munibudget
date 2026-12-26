/**
 * Reading the data repository's files from a folder, and building the site's data from them.
 *
 * - `buildSiteData` gives the contents of the site's three data files, from a folder that holds the data
 *   repository, whichever commit it is at.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  directoryFromSnapshot,
  sourceIdsIn,
  sourcesFromRecords,
  townsFromSnapshot,
  type SnapshotFiles,
} from '../src/data/snapshot.ts';
import type { Municipality } from '../src/data/municipalityDirectory.ts';
import type { Source, SourceId } from '../src/data/sources.ts';
import type { TownFacts } from '../src/data/townFacts.ts';
import { MUNICIPALITY_LIST } from '../src/metrics/metrics.ts';

/** The contents of the site's data files, each named as in `src/data/`. */
export type SiteData = {
  /** The figures the site shows for each town, sorted by name. */
  towns: TownFacts[];

  /** Every municipality in the state, for the town chooser. */
  municipalities: Municipality[];

  /** The sources that the figures cite. */
  sources: Source[];
};

/** Where the data repository keeps the files the site uses. */
const DATA_PATHS = {
  towns: 'data/munibudget',
  municipalities: 'data/tidy/municipalities.csv',
  sourcePaths: 'sources/staging-paths.csv',
  sources: 'sources',
};

/** A JSON file's contents, parsed. */
function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Reads the files the towns' figures come from, from the data repository's folder. */
function readSnapshotFiles(folder: string): SnapshotFiles {
  const townsFolder = join(folder, DATA_PATHS.towns);

  return {
    towns: readdirSync(townsFolder)
      .filter((name) => name.endsWith('.json'))
      .map((name) => readJson(join(townsFolder, name))),
    municipalitiesCsv: readFileSync(join(folder, DATA_PATHS.municipalities), 'utf8'),
    sourcePathsCsv: readFileSync(join(folder, DATA_PATHS.sourcePaths), 'utf8'),
  };
}

/** Reads the records of the given sources from a folder, leaving out those that have none there. */
function readSourceRecords(folder: string, ids: SourceId[]): unknown[] {
  return ids
    .map((id) => join(folder, DATA_PATHS.sources, `${id}.json`))
    .filter((path) => existsSync(path))
    .map(readJson);
}

/**
 * Builds the site's data from a folder that holds the data repository. Throws if the data does not have what
 * the site needs, or if a figure cites a source that is not described.
 */
export function buildSiteData(folder: string): SiteData {
  const files = readSnapshotFiles(folder);
  const towns = townsFromSnapshot(files);
  const sourceIds = sourceIdsIn([towns, MUNICIPALITY_LIST]);

  return {
    towns,
    municipalities: directoryFromSnapshot(files.municipalitiesCsv, readJson('data/municipality-name-corrections.json')),
    sources: sourcesFromRecords(sourceIds, {
      records: readSourceRecords(folder, sourceIds),
      unrecorded: readJson('data/unrecorded-sources.json'),
      sourcePathsCsv: files.sourcePathsCsv,
    }),
  };
}
