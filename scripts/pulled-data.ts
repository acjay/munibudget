/**
 * Reading the data repository's files from a folder, and building the site's data from them.
 *
 * - `buildSiteData` gives the contents of the site's three data files, from a folder that holds the data
 *   repository, whichever commit it is at.
 * - `siteDataAt` does the same for a pinned commit, which it downloads to a temporary folder.
 */

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { csvParse } from 'd3-dsv';

import {
  directoryFromSnapshot,
  sourceIdsIn,
  sourceReader,
  townsFromSnapshot,
  type SnapshotFiles,
  type TownLeftOut,
  type UnknownInTown,
} from '../src/data/snapshot.ts';
import type { TownBudgetLines } from '../src/data/budgetLines.ts';
import type { Municipality } from '../src/data/municipalityDirectory.ts';
import type { Source } from '../src/data/sources.ts';
import type { TownFacts } from '../src/data/townFacts.ts';
import { MUNICIPALITY_LIST } from '../src/metrics/metrics.ts';
import { fetchData, type DataPin } from './data-pin.ts';
import { SOURCE_PATHS_FILE, SOURCE_RECORDS_FILE, TOWNS_FOLDER } from './stored-files.ts';

/** The contents of the site's data files, each named as in `src/data/`. */
export type SiteData = {
  /** The figures the site shows for each town, sorted by name. */
  towns: TownFacts[];

  /** Every municipality in the state, for the town chooser. */
  municipalities: Municipality[];

  /** The sources that the figures cite. */
  sources: Source[];
};

/**
 * The site's data, the lines of each town's budgets by the town's key, which have files of their own, the towns left out of it because their files have errors, and what the other towns' files
 * hold that the site counts as "other" because its code does not know it.
 */
export type SiteDataBuild = {
  data: SiteData;
  budgetLines: Record<string, TownBudgetLines>;
  leftOut: TownLeftOut[];
  unknown: UnknownInTown[];
};

/** Where the data repository keeps the files the site uses. */
const DATA_PATHS = {
  towns: TOWNS_FOLDER,
  municipalities: 'data/tidy/municipalities.csv',

  // Where commits from before the sources were in R2 have the list of source paths. Their records are one file
  // each, in the same folder.
  sourcePathsCsv: 'sources/staging-paths.csv',
  sources: 'sources',
};

/** A JSON file's contents, parsed. */
function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Reads the list that gives the source of each path that the towns' files cite. */
function readSourcePaths(folder: string): unknown {
  const path = join(folder, SOURCE_PATHS_FILE);

  return existsSync(path) ? readJson(path) : csvParse(readFileSync(join(folder, DATA_PATHS.sourcePathsCsv), 'utf8'));
}

/** Reads the files the towns' figures come from, from the data repository's folder. */
function readSnapshotFiles(folder: string): SnapshotFiles {
  const townsFolder = join(folder, DATA_PATHS.towns);

  return {
    towns: readdirSync(townsFolder)
      .filter((name) => name.endsWith('.json'))
      .map((name) => readJson(join(townsFolder, name))),
    municipalitiesCsv: readFileSync(join(folder, DATA_PATHS.municipalities), 'utf8'),
    sourcePaths: readSourcePaths(folder),
  };
}

/** Reads every source's record. */
function readSourceRecords(folder: string): unknown {
  const path = join(folder, SOURCE_RECORDS_FILE);
  if (existsSync(path)) {
    return readJson(path);
  }

  return readdirSync(join(folder, DATA_PATHS.sources), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.json'))
    .map((name) => readJson(join(folder, DATA_PATHS.sources, name)));
}

/**
 * Builds the site's data from a folder that holds the data repository. It leaves out a town whose file has an
 * error, or cites a source that is not described. Throws if no town can be used, or if the data that all
 * towns need is missing.
 */
export function buildSiteData(folder: string): SiteDataBuild {
  const files = readSnapshotFiles(folder);
  const describeSources = sourceReader({ records: readSourceRecords(folder), sourcePaths: files.sourcePaths });

  /** The sources that some data cites. Throws if one is not described. */
  function sourcesOf(cited: unknown): Source[] {
    return describeSources(sourceIdsIn(cited));
  }

  const { towns, budgetLines, leftOut, unknown } = townsFromSnapshot(files, sourcesOf);

  return {
    data: {
      towns,
      municipalities: directoryFromSnapshot(files.municipalitiesCsv),
      sources: sourcesOf([towns, MUNICIPALITY_LIST]),
    },
    budgetLines,
    leftOut,
    unknown,
  };
}

/** The site's data as a pinned commit gives it. Throws as `fetchData` and `buildSiteData` do. */
export async function siteDataAt(pin: DataPin): Promise<SiteDataBuild> {
  const folder = mkdtempSync(join(tmpdir(), 'munibudget-data-'));
  try {
    await fetchData(pin, folder);

    return buildSiteData(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
