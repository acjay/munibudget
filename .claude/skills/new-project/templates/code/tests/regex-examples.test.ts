/**
 * Every regular expression with examples (`withExamples` in src/regex.ts)
 * matches what its examples say it does, and rejects what they say it
 * rejects. The files that use `withExamples` are found and loaded here, so a
 * new pattern is checked without listing it anywhere.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { allRegexExamples, regexExampleProblems } from '../src/regex.ts';

const root = join(import.meta.dirname, '..');

/** The source files that give patterns examples, tests aside. */
const files = ['src', 'scripts']
  .flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' }).map((file) => join(root, folder, file)),
  )
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.endsWith('regex.ts'))
  .filter((file) => readFileSync(file, 'utf8').includes('withExamples('));

/** How many patterns each file gives examples. */
const countIn = (file: string) => readFileSync(file, 'utf8').split('withExamples(').length - 1;

describe('regular expressions’ examples', async () => {
  for (const file of files) {
    await import(pathToFileURL(file).href);
  }
  const patterns = allRegexExamples();

  it('are found, every one', () => {
    expect(files.length).toBeGreaterThan(0);
    expect(patterns.length).toBe(files.reduce((total, file) => total + countIn(file), 0));
  });

  for (const [pattern, examples] of patterns) {
    it(`hold for ${pattern}`, () => {
      expect(regexExampleProblems(pattern, examples)).toEqual([]);
    });
  }

  it('catch a pattern that doesn’t do what its examples say', () => {
    expect(
      regexExampleProblems(/(?<letter>[A-G])(?<sign>#)?/u, {
        matches: { 'C#': { letter: 'C' } },
        rejects: ['xyz', 'B'],
      }),
    ).toEqual(['"C#" captures {"letter":"C","sign":"#"}, not {"letter":"C"}', '"B" shouldn\'t match, but matches "B"']);
  });
});
