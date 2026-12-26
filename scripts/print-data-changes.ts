/**
 * Prints how the site's data files differ from an earlier commit's, as Markdown for a pull request's
 * description. Run it with `npm run --silent data:changes`, which compares with `origin/main`, or name
 * another commit after `--`. Fails if git does not have that commit.
 */

import { execFileSync } from 'node:child_process';

import { describeChanges, type DataFiles } from './data-changes.ts';
import { readJson } from './snapshot-files.ts';

/** Room for the largest data file, in bytes: far more than any is now. */
const LARGEST_FILE = 100 * 1024 * 1024;

const base = process.argv[2] ?? 'origin/main';

/** A data file as it was in the earlier commit, or an empty list if that commit did not have it. */
function readAtBase(path: string): unknown {
  const isThere = execFileSync('git', ['ls-tree', '--name-only', base, path], { encoding: 'utf8' }) !== '';

  return isThere
    ? JSON.parse(execFileSync('git', ['show', `${base}:${path}`], { encoding: 'utf8', maxBuffer: LARGEST_FILE }))
    : [];
}

/** The three data files, read by the given function. */
function dataFiles(read: (path: string) => unknown): DataFiles {
  return {
    towns: read('src/data/towns.json'),
    municipalities: read('src/data/municipalities.json'),
    sources: read('src/data/sources.json'),
  };
}

console.log(describeChanges(dataFiles(readAtBase), dataFiles(readJson)));
