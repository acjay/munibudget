/**
 * Works out whether the data repository has data that the site does not show yet, for the workflow that
 * opens a pull request for it (`.github/workflows/update-data.yml`).
 *
 * If it has, it moves the pin in `data.lock.json` to the latest commit, and writes the pull request's
 * description to the file named on the command line. If nothing on the site would change, it leaves the pin
 * alone and writes no file, even if other parts of the data repository changed.
 *
 * New data that this code cannot read is still proposed, with the error in the description, because someone
 * has to change the code before the site can use it.
 */

import { writeFileSync } from 'node:fs';

import { describeChanges, hasChanges } from './data-changes.ts';
import { compareUrl, latestCommit, readPin, writePin } from './data-pin.ts';
import { siteDataAt, type SiteDataBuild } from './pulled-data.ts';
import { DownloadError } from './stored-files.ts';

/** The most of an error to show, in characters. */
const LONGEST_ERROR = 4000;

/**
 * The site's data from the new commit, or the error that reading it gives. Throws if the data could not be
 * downloaded, because that says nothing about the data.
 */
async function tryNewData(commit: string): Promise<{ build: SiteDataBuild } | { error: string }> {
  try {
    return { build: await siteDataAt({ ...pin, commit }) };
  } catch (error) {
    if (error instanceof DownloadError) {
      throw error;
    }

    return { error: error instanceof Error ? error.message : String(error) };
  }
}

const descriptionFile = process.argv[2];
if (!descriptionFile) {
  throw new Error('Name the file to write the description to.');
}

const pin = readPin();
const latest = { ...pin, commit: latestCommit(pin.repository) };
const before = await siteDataAt(pin);
const result = await tryNewData(latest.commit);

if ('build' in result && !hasChanges(before, result.build)) {
  console.log(`No changes: the site already shows everything it uses from ${latest.commit.slice(0, 7)}.`);
} else {
  const description =
    'build' in result
      ? describeChanges(before, result.build)
      : [
          '### ⚠️ This data needs a change to the site’s code',
          'The site cannot be built from it, so do not merge this as it is. Change the code on a branch of its own, and move the pin there too. The error:',
          `\`\`\`\n${result.error.slice(0, LONGEST_ERROR).replaceAll('```', "'''")}\n\`\`\``,
        ].join('\n\n');

  writePin(latest);
  writeFileSync(
    descriptionFile,
    `${description}\n\n[All the changes in the data repository](${compareUrl(pin, latest)})\n`,
  );
  console.log(`Moved the pin to ${latest.commit}.`);
}
