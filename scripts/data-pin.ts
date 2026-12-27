/**
 * The pin: the commit of the data repository (acjay/munibudget-data) that the site is built from, named in
 * `data.lock.json`. The data itself is not in this repository. Merging a change to the pin is what
 * publishes new data, and reverting it brings the old data back.
 *
 * - `readPin` reads the pin, and `writePin` changes its commit.
 * - `fetchData` downloads the data that the site uses, at a commit: the towns' files and the descriptions of
 *   their sources from R2, and the rest from the repository.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { z } from 'zod';

import {
  downloadFiles,
  SOURCE_INDEX_PATH,
  sourceFilesIn,
  TOWN_INDEX_PATH,
  townFilesIn,
  TOWNS_FOLDER,
  type StoredFile,
} from './stored-files.ts';

export const PIN_FILE = 'data.lock.json';

/**
 * The parts of the data repository that the site uses from git. Its scripts and other tables are left out.
 */
const USED_PATHS = ['data/tidy/municipalities.csv', 'data/boundaries'];

/** A part of the data that is in R2, listed by an index, or in a folder of git in commits from before the index. */
type StoredPart = { indexPath: string; folder: string; filesIn: (indexText: string) => StoredFile[] };

const STORED_PARTS: StoredPart[] = [
  { indexPath: TOWN_INDEX_PATH, folder: TOWNS_FOLDER, filesIn: townFilesIn },
  { indexPath: SOURCE_INDEX_PATH, folder: 'sources', filesIn: sourceFilesIn },
];

const pinSchema = z.object({
  /** The data repository, as owner/name. */
  repository: z.string().regex(/^[\w.-]+\/[\w.-]+$/),

  /** The full hash of the commit to build with. */
  commit: z.string().regex(/^[0-9a-f]{40}$/),
});

export type DataPin = z.infer<typeof pinSchema>;

/** Checks the text of a pin file. Throws an error that names the field that is wrong. */
export function parsePin(text: string): DataPin {
  return pinSchema.parse(JSON.parse(text));
}

/** The pin in this repository. */
export function readPin(): DataPin {
  return parsePin(readFileSync(PIN_FILE, 'utf8'));
}

/** Replaces the pin in this repository. */
export function writePin({ repository, commit }: DataPin): void {
  writeFileSync(PIN_FILE, `{ "repository": "${repository}", "commit": "${commit}" }\n`);
}

/** The latest commit on the data repository's main branch. */
export function latestCommit(repository: string): string {
  const line = execFileSync('git', ['ls-remote', repositoryUrl(repository), 'refs/heads/main'], { encoding: 'utf8' });

  return line.split('\t')[0];
}

/**
 * Downloads the data that the site uses, at the pinned commit, into a new or empty folder, with the data
 * repository's paths. The towns' files and the descriptions of sources come from R2, in the versions that the
 * commit's indexes list. A commit from before there was an index has those files in the repository, so they
 * come from there.
 *
 * The repository and the stored files are public, so this needs no token. It passes over files that the
 * commit does not have, as older ones lack some. Throws if the commit does not exist, and a `DownloadError`
 * if a stored file cannot be downloaded.
 */
export async function fetchData({ repository, commit }: DataPin, folder: string): Promise<void> {
  mkdirSync(folder, { recursive: true });
  const git = (...words: string[]): void => {
    execFileSync('git', ['-C', folder, ...words], { stdio: ['ignore', 'ignore', 'inherit'] });
  };

  git('init', '--quiet');
  git('fetch', '--quiet', '--depth', '1', repositoryUrl(repository), commit);

  /** Which of some paths the commit has. */
  function presentOf(paths: string[]): string[] {
    const names = execFileSync('git', ['-C', folder, 'ls-tree', '--name-only', 'FETCH_HEAD', '--', ...paths], {
      encoding: 'utf8',
    });

    return names.split('\n').filter((name) => name !== '');
  }

  const indexes = presentOf(STORED_PARTS.map((part) => part.indexPath));
  const storedPaths = STORED_PARTS.map((part) => (indexes.includes(part.indexPath) ? part.indexPath : part.folder));
  git('checkout', '--quiet', 'FETCH_HEAD', '--', ...presentOf([...USED_PATHS, ...storedPaths]));

  for (const part of STORED_PARTS.filter(({ indexPath }) => indexes.includes(indexPath))) {
    await downloadFiles(part.filesIn(readFileSync(join(folder, part.indexPath), 'utf8')), folder);
  }
}

function repositoryUrl(repository: string): string {
  return `https://github.com/${repository}.git`;
}

/** The address of the page on GitHub that shows what changed in the data repository between two pins. */
export function compareUrl(before: DataPin, after: DataPin): string {
  return `https://github.com/${after.repository}/compare/${before.commit}...${after.commit}`;
}
