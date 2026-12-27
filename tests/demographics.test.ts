import { describe, expect, it } from 'vitest';

import { DEMOGRAPHIC_SHARES, readDemographics, type DemographicShare } from '../src/data/demographics.ts';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';
import { formattedValue, metricFor } from '../src/metrics/metrics.ts';

const towns = parseTowns(townsJson);

/** The groups of shares that split a whole between them. */
const WHOLES: Record<string, DemographicShare[]> = {
  ages: ['under18', 'from18To24', 'from25To44', 'from45To64', 'over65'],
  races: ['white', 'asian', 'black', 'hispanic', 'twoOrMoreRaces', 'otherRace'],
  households: ['marriedCouples', 'otherFamilies', 'livingAlone', 'otherHouseholds'],
  'occupied homes': ['ownerOccupied', 'renterOccupied'],
};

describe('the demographics of the towns', () => {
  it.each(Object.entries(WHOLES))('has %s that add up to the whole, in every town', (_name, shares) => {
    for (const town of towns) {
      const sum = shares.reduce((total, share) => total + town.demographics.shares[share]!.share, 0);

      expect(sum, town.place).toBeCloseTo(1, 10);
    }
  });

  it('has every share for every town, with a margin of error', () => {
    for (const town of towns) {
      for (const share of DEMOGRAPHIC_SHARES) {
        const estimate = town.demographics.shares[share];

        expect(estimate, `${town.place}, ${share}`).not.toBeNull();
        expect(estimate!.share).toBeGreaterThanOrEqual(0);
        expect(estimate!.share).toBeLessThanOrEqual(1);

        // Zero is for a share of all or none, in the smallest towns.
        expect(estimate!.marginOfError).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('has the figures of the Census tables for Metuchen', () => {
    const metuchen = towns.find((town) => town.key === 'metuchen')!;

    // Owner occupied: 4,064 of 5,450 homes, with margins of error of 215 and 250.
    expect(metuchen.demographics.shares.ownerOccupied!.share).toBeCloseTo(4064 / 5450, 10);
    expect(metuchen.demographics.shares.ownerOccupied!.marginOfError).toBeCloseTo(0.0197, 4);
    expect(metuchen.demographics.medianAge!.value).toBe(39.1);
    expect(formattedValue(metricFor('medianAge'), metuchen)).toBe('39.1');
    expect(formattedValue(metricFor('householdSize'), metuchen)).toBe('2.78');
  });

  it('leaves out the change in population where the censuses did not count the town as a whole', () => {
    const princeton = towns.find((town) => town.key === 'princeton')!;

    expect(formattedValue(metricFor('populationChange'), princeton)).toBeNull();
  });

  it('keeps the counts of the population in order, one for each year', () => {
    for (const town of towns) {
      const years = town.demographics.populationHistory.map((count) => count.year);

      expect(years, town.place).toEqual([...new Set(years)].sort((first, second) => first - second));
    }
  });
});

describe('readDemographics', () => {
  const sourceOf = (table: string): string => `census/${table}`;

  it('gives null for tables that a town does not have', () => {
    const { shares, medianAge } = readDemographics({ years: '2020-2024', tables: {}, sourceOf }, []);

    expect(medianAge).toBeNull();
    expect(Object.values(shares).every((share) => share === null)).toBe(true);
  });

  it('fails if a table does not have the rows it should', () => {
    const tables = { B25003: { rows: [{ row: 'Total', estimate: 10, margin_of_error: 1 }] } };

    expect(() => readDemographics({ years: '2020-2024', tables, sourceOf }, [])).toThrow(/B25003 has no row/);
  });
});
