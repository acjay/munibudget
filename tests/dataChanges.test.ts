/** Tests for the summary of data changes that goes in a pull request's description. */

import { describe, expect, it } from 'vitest';

import { describeChanges } from '../scripts/data-changes.ts';
import type { SiteData } from '../scripts/pulled-data.ts';
import municipalities from '../src/data/municipalities.json';
import { parseSources } from '../src/data/sources.ts';
import sourcesJson from '../src/data/sources.json';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';

const towns = parseTowns(townsJson);
const before: SiteData = { towns, municipalities, sources: [...parseSources(sourcesJson).values()] };

/** The data with Metuchen's population changed. */
function withPopulation(population: number): SiteData {
  const changed = towns.map((town) =>
    town.key === 'metuchen' ? { ...town, population: { ...town.population, value: population } } : town,
  );

  return { ...before, towns: changed };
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
    expect(describeChanges(before, { ...before, towns: towns.toReversed() })).toContain('(0)</summary>');
  });
});
