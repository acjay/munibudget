/**
 * Where the snapshot of the data repository is kept, and how to read it from the disk. The snapshot is
 * the part of acjay/munibudget-data that the site uses, copied by `scripts/pull-snapshot.ts`.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { SnapshotFiles } from '../src/data/snapshot.ts';
import type { SourceId } from '../src/data/sources.ts';

export const SNAPSHOT_FOLDER = 'data/snapshot';

/** The snapshot's files, by what they hold. The paths are the same as in the data repository. */
export const SNAPSHOT_PATHS = {
  towns: 'data/munibudget',
  municipalities: 'data/tidy/municipalities.csv',
  sourcePaths: 'sources/staging-paths.csv',
  sources: 'sources',
};

/** A JSON file's contents, parsed. */
export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Reads the files the towns' figures come from, from a folder laid out as the data repository is. */
export function readSnapshotFiles(folder: string): SnapshotFiles {
  const townsFolder = join(folder, SNAPSHOT_PATHS.towns);

  return {
    towns: readdirSync(townsFolder)
      .filter((name) => name.endsWith('.json'))
      .map((name) => readJson(join(townsFolder, name))),
    municipalitiesCsv: readFileSync(join(folder, SNAPSHOT_PATHS.municipalities), 'utf8'),
    sourcePathsCsv: readFileSync(join(folder, SNAPSHOT_PATHS.sourcePaths), 'utf8'),
  };
}

/** The path of a source's record, relative to the data repository's top folder. */
export function sourceRecordPath(id: SourceId): string {
  return `${SNAPSHOT_PATHS.sources}/${id}.json`;
}

/** Reads the records of the given sources from a folder, leaving out those that have none there. */
export function readSourceRecords(folder: string, ids: SourceId[]): unknown[] {
  return ids
    .map((id) => join(folder, sourceRecordPath(id)))
    .filter((path) => existsSync(path))
    .map(readJson);
}
