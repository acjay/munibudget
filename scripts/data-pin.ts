/**
 * The pin: the commit of the data repository (acjay/munibudget-data) that the site is built from, named in
 * `data.lock.json`. The data itself is not in this repository. Merging a change to the pin is what
 * publishes new data, and reverting it brings the old data back.
 *
 * - `readPin` reads the pin, and `writePin` changes its commit.
 * - `fetchData` downloads the data repository's files that the site uses, at a commit.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { z } from 'zod';

export const PIN_FILE = 'data.lock.json';

/** The parts of the data repository that the site uses. Its scripts and other tables are left out. */
const USED_PATHS = ['data/munibudget', 'data/tidy/municipalities.csv', 'data/boundaries', 'sources'];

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
 * Downloads the files that the site uses from the data repository, at the pinned commit, into a new or empty
 * folder, with the same paths. The repository is public,
 * so this needs no token. It passes over files that the commit does not have, as older ones lack some. Throws
 * if the commit does not exist or cannot be downloaded.
 */
export function fetchData({ repository, commit }: DataPin, folder: string): void {
  mkdirSync(folder, { recursive: true });
  const git = (...words: string[]): void => {
    execFileSync('git', ['-C', folder, ...words], { stdio: ['ignore', 'ignore', 'inherit'] });
  };

  git('init', '--quiet');
  git('fetch', '--quiet', '--depth', '1', repositoryUrl(repository), commit);
  const present = execFileSync('git', ['-C', folder, 'ls-tree', '--name-only', 'FETCH_HEAD', '--', ...USED_PATHS], {
    encoding: 'utf8',
  });
  git('checkout', '--quiet', 'FETCH_HEAD', '--', ...present.trim().split('\n'));
}

function repositoryUrl(repository: string): string {
  return `https://github.com/${repository}.git`;
}

/** The address of the page on GitHub that shows what changed in the data repository between two pins. */
export function compareUrl(before: DataPin, after: DataPin): string {
  return `https://github.com/${after.repository}/compare/${before.commit}...${after.commit}`;
}
