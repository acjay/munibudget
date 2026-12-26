/** Tests for the summary of data changes that goes in a pull request's description. */

import { describe, expect, it } from 'vitest';

import { describeChanges, type DataFiles } from '../scripts/data-changes.ts';
import municipalities from '../src/data/municipalities.json';
import sources from '../src/data/sources.json';
import towns from '../src/data/towns.json';

const before: DataFiles = { towns, municipalities, sources };

/** The data with Metuchen's population changed. */
function withPopulation(population: number): DataFiles {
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

  it('still lists the values when the old data has another form', () => {
    const description = describeChanges({ ...before, towns: [{ key: 'metuchen', kind: 'borough' }] }, before);

    expect(description).toContain('Cannot be compared');
    expect(description).toContain('metuchen › population › value | *none* | 15,144');
  });
});
