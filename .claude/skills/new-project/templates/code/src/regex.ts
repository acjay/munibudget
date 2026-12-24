/**
 * Regular-expression helpers. Patterns name their capture groups, e.g.
 * `(?<letter>[A-G])`, so code reads them by name rather than by position,
 * and those that do real work come with examples (`withExamples`).
 */

/** A match's named groups, any that didn't take part left undefined. */
export type Groups = Record<string, string | undefined>;

/**
 * `text.replace(pattern, …)`, with each match's named groups given by name:
 * `replaceMatches("C#", ACCIDENTAL, ({ letter, sign }) => …)`.
 */
export function replaceMatches(
  text: string,
  pattern: RegExp,
  replace: (groups: Groups, match: string) => string,
): string {
  return text.replace(pattern, (match: string, ...rest: unknown[]) => {
    // With named groups, a replacer's last argument is the groups object.
    const groups = rest.at(-1);
    return replace(typeof groups === 'object' && groups !== null ? (groups as Groups) : {}, match);
  });
}

/**
 * Examples of what a regular expression matches and doesn't, kept beside it
 * to show what it's for at a glance. A test checks every one (see
 * tests/regex-examples.test.ts), so they can't drift from the pattern.
 */
export type RegexExamples = {
  /**
   * Inputs it matches, each with what it captures: its named groups, any
   * that don't take part left out, or for a pattern without groups, the text
   * it matches. E.g. `{ 'at α1 and': { letter: 'α', octave: '1' } }`.
   */
  matches: Record<string, Groups | string>;

  /** Inputs it doesn't match anywhere. */
  rejects?: string[];
};

const examples = new Map<RegExp, RegexExamples>();

/**
 * A regular expression, given back unchanged, with examples of what it
 * matches and doesn't:
 *
 *   const NOTE = withExamples(/(?<letter>\p{Script=Greek})(?<octave>\d)/u, {
 *     matches: { 'at α1': { letter: 'α', octave: '1' } },
 *     rejects: ['α', 'a1'],
 *   });
 */
export function withExamples<Pattern extends RegExp>(pattern: Pattern, patternExamples: RegexExamples): Pattern {
  examples.set(pattern, patternExamples);
  return pattern;
}

/** Every pattern given examples so far, for the test that checks them. */
export function allRegexExamples(): [RegExp, RegexExamples][] {
  return [...examples];
}

/** Where a pattern goes wrong on its examples, as one line each; none if it's right. */
export function regexExampleProblems(pattern: RegExp, { matches, rejects = [] }: RegexExamples): string[] {
  // A fresh copy, without the global and sticky flags, so earlier searches don't move where it starts.
  const fresh = new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''));
  const problems: string[] = [];

  for (const [input, expected] of Object.entries(matches)) {
    const match = input.match(fresh);
    if (!match) {
      problems.push(`${JSON.stringify(input)} should match, but doesn't`);
      continue;
    }

    // What it captured: the named groups that took part, or the matched text.
    const captured =
      typeof expected === 'string'
        ? match[0]
        : Object.fromEntries(Object.entries(match.groups ?? {}).filter(([, value]) => value !== undefined));
    if (JSON.stringify(captured) !== JSON.stringify(expected)) {
      problems.push(`${JSON.stringify(input)} captures ${JSON.stringify(captured)}, not ${JSON.stringify(expected)}`);
    }
  }

  for (const input of rejects) {
    const match = input.match(fresh);
    if (match) {
      problems.push(`${JSON.stringify(input)} shouldn't match, but matches ${JSON.stringify(match[0])}`);
    }
  }

  return problems;
}
