#!/usr/bin/env node
/**
 * Compare captures (see capture.cjs) of the old build, taken twice, with
 * one of the new build. A state that differs between the two old captures
 * is noise (timing, randomness), not a change, and is left out.
 *
 *   node compare.cjs old-1.json old-2.json new.json [--show 1]
 *
 * Exits 1 if anything really differs, and prints where the first
 * differences start (--show of them, default 1).
 */

const fs = require('fs');

const [oldFile, oldAgainFile, newFile] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const showIndex = process.argv.indexOf('--show');
const show = showIndex === -1 ? 1 : Number(process.argv[showIndex + 1]);
if (!newFile) {
  console.error('Usage: compare.cjs old-1.json old-2.json new.json [--show N]');
  process.exit(1);
}

const [before, beforeAgain, after] = [oldFile, oldAgainFile, newFile].map((file) =>
  JSON.parse(fs.readFileSync(file, 'utf8')),
);

/** Where two strings first differ, with some context either side. */
function firstDifference(a, b) {
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  const from = Math.max(0, at - 120);
  return { at, before: a.slice(from, at + 200), after: b.slice(from, at + 200) };
}

let compared = 0;
let noisy = 0;
const differences = [];

for (const [page, states] of Object.entries(before)) {
  const newStates = after[page];
  if (!newStates) {
    differences.push({ page, note: 'missing from the new capture' });
    continue;
  }
  if (newStates.length !== states.length) {
    differences.push({ page, note: `${states.length} states before, ${newStates.length} after` });
  }

  states.forEach((state, index) => {
    if (state !== beforeAgain[page]?.[index]) {
      noisy++;
      return;
    }
    compared++;
    if (state !== newStates[index]) {
      differences.push({ page, index, ...firstDifference(state, newStates[index] ?? '') });
    }
  });
}
for (const page of Object.keys(after)) {
  if (!(page in before)) differences.push({ page, note: 'only in the new capture' });
}

console.log(`${Object.keys(before).length} pages, ${compared} states compared, ${noisy} left out as noisy`);
console.log(`${differences.length} differ`);
for (const difference of differences.slice(0, show)) {
  console.log('\n---', difference.page, difference.index ?? '', difference.note ?? '');
  if (difference.before !== undefined) {
    console.log('before:', difference.before);
    console.log('after: ', difference.after);
  }
}
for (const difference of differences.slice(show)) {
  console.log('also:', difference.page, difference.index ?? '', difference.note ?? '');
}
process.exit(differences.length > 0 ? 1 : 0);
