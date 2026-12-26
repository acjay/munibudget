/**
 * Moves the pin in `data.lock.json` to the data repository's latest commit, or to the one named. Run it with
 * `npm run data:update`, or `npm run data:update -- <commit>`, which also builds the site's data from it.
 */

import { latestCommit, parsePin, readPin, writePin } from './data-pin.ts';

const { repository } = readPin();
const commit = process.argv[2] ?? latestCommit(repository);

writePin(parsePin(JSON.stringify({ repository, commit })));
console.log(`Pinned ${repository}@${commit}.`);
