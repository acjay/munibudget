/**
 * Updates the snapshot of the data repository (acjay/munibudget-data) in `data/snapshot/`, the copy that
 * the site is built from. Run it with `npm run data:pull`, which takes the latest commit on `main`, or
 * with `npm run data:pull -- <commit>` for a particular one. Then run `npm run data`.
 *
 * It copies the towns' files, the table of municipalities, the list of source paths, and the records of
 * the sources that the site cites, and writes the commit to `data/snapshot/VERSION`. The snapshot is
 * committed here, so that a pull request shows exactly which data changed and a build needs nothing else.
 *
 * Fails, leaving the old snapshot in place, if the commit cannot be fetched or its data does not have
 * what the site needs.
 */

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MUNICIPALITY_LIST } from '../src/metrics/metrics.ts';
import { sourceIdsIn, townsFromSnapshot } from '../src/data/snapshot.ts';
import { readSnapshotFiles, SNAPSHOT_FOLDER, SNAPSHOT_PATHS, sourceRecordPath } from './snapshot-files.ts';

const DATA_REPOSITORY = 'https://github.com/acjay/munibudget-data.git';

const requested = process.argv[2] ?? 'main';
const checkout = mkdtempSync(join(tmpdir(), 'munibudget-data-'));

/** Runs a git command in the temporary checkout, and returns what it prints. */
function git(...words: string[]): string {
  return execFileSync('git', ['-C', checkout, ...words], { encoding: 'utf8' }).trim();
}

try {
  git('init', '--quiet');
  git('fetch', '--quiet', '--depth', '1', DATA_REPOSITORY, requested);
  git('checkout', '--quiet', 'FETCH_HEAD');

  // Reading the figures first shows which sources they cite, and that the data is complete.
  const towns = townsFromSnapshot(readSnapshotFiles(checkout));
  const records = sourceIdsIn([towns, MUNICIPALITY_LIST])
    .map(sourceRecordPath)
    .filter((path) => existsSync(join(checkout, path)));

  rmSync(SNAPSHOT_FOLDER, { recursive: true, force: true });
  for (const path of [SNAPSHOT_PATHS.towns, SNAPSHOT_PATHS.municipalities, SNAPSHOT_PATHS.sourcePaths, ...records]) {
    cpSync(join(checkout, path), join(SNAPSHOT_FOLDER, path), { recursive: true });
  }

  const commit = git('rev-parse', 'HEAD');
  writeFileSync(join(SNAPSHOT_FOLDER, 'VERSION'), `${commit}\n`);
  console.log(`Copied ${towns.length} towns and ${records.length} source records from commit ${commit}.`);
} finally {
  rmSync(checkout, { recursive: true, force: true });
}
