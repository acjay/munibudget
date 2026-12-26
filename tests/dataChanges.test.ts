/** Tests for the summary of data changes that goes in a pull request's description. */

import { describe, expect, it } from 'vitest';

import { describeChanges, hasChanges } from '../scripts/data-changes.ts';
import type { SiteDataBuild } from '../scripts/pulled-data.ts';
import municipalities from '../src/data/municipalities.json';
import { parseSources } from '../src/data/sources.ts';
import sourcesJson from '../src/data/sources.json';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';

const towns = parseTowns(townsJson);
const data = { towns, municipalities, sources: [...parseSources(sourcesJson).values()] };
const before: SiteDataBuild = { data, leftOut: [] };

/** The data with Metuchen's population changed. */
function withPopulation(population: number): SiteDataBuild {
  const changed = towns.map((town) =>
    town.key === 'metuchen' ? { ...town, population: { ...town.population, value: population } } : town,
  );

  return { data: { ...data, towns: changed }, leftOut: [] };
}

describe('describeChanges', () => {
  it('says so when nothing changed', () => {
    expect(describeChanges(before, before).match(/No changes\./g)).toHaveLength(2);
  });

  it('lists the figures that follow from a changed value, for that town only, and the value itself', () => {
    const description = describeChanges(before, withPopulation(20000));

    expect(description).toContain('| Metuchen | Population | 15,144 (');
    expect(description).toContain('| Metuchen | Spending per resident | $6,566 (');
    expect(description).toContain('| Towns | metuchen › population › value | 15,144 | 20,000 |');
    expect(description).toContain('(1)</summary>');
    expect(description).not.toContain('| Edison |');
  });

  it('shows no change when a list is only in another order', () => {
    expect(describeChanges(before, { data: { ...data, towns: towns.toReversed() }, leftOut: [] })).toContain(
      '(0)</summary>',
    );
  });

  it('fits in a pull request even when nearly everything changes, and says how much it left out', () => {
    const renamed = municipalities.map((municipality) => ({
      ...municipality,
      name: `${municipality.name}, ${'a long name '.repeat(20)}`,
    }));
    const description = describeChanges(before, {
      data: { ...data, municipalities: renamed },
      leftOut: renamed.map(({ name }) => ({ name, reason: 'a long reason '.repeat(100) })),
    });

    // GitHub's limit for a description.
    expect(description.length).toBeLessThan(65_536);
    expect(description).toMatch(/…and \d+ more, which do not fit here\./);
    expect(description).toMatch(/…and \d+ more towns\./);
  });
});

describe('hasChanges', () => {
  it('is true only when a value differs', () => {
    expect(hasChanges(before, before)).toBe(false);
    expect(hasChanges(before, withPopulation(20000))).toBe(true);
  });
});
