/**
 * Prints what changes on the site between the data that an earlier commit pins and the data pinned now, as
 * Markdown for a pull request's description. Run it with `npm run --silent data:changes`, which compares
 * with `origin/main`, or name another commit after `--`.
 *
 * It builds both versions with the code as it is now, so that a change to the code does not show as a change
 * to the data. Fails if the earlier commit has no pin, or if this code cannot read its data.
 */

import { execFileSync } from 'node:child_process';

import { describeChanges } from './data-changes.ts';
import { compareUrl, parsePin, PIN_FILE, readPin } from './data-pin.ts';
import { siteDataAt } from './pulled-data.ts';

const base = process.argv[2] ?? 'origin/main';
const before = parsePin(execFileSync('git', ['show', `${base}:${PIN_FILE}`], { encoding: 'utf8' }));
const after = readPin();

console.log(describeChanges(await siteDataAt(before), await siteDataAt(after)));
console.log(`\n[All the changes in the data repository](${compareUrl(before, after)})`);
