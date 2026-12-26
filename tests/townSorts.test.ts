import { describe, expect, it } from 'vitest';

import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';
import { readMetric } from '../src/metrics/metrics.ts';
import { rankTowns, TOWN_SORTS, townSortMetric } from '../src/metrics/townSorts.ts';

const towns = parseTowns(townsJson);

describe('rankTowns', () => {
  it.each(TOWN_SORTS.map((option) => option.metric))('orders every town by %s, in both directions', (metric) => {
    const largestFirst = rankTowns(towns, metric, 'largestFirst').map(({ town }) => readMetric(metric, town)?.value);
    const smallestFirst = rankTowns(towns, metric, 'smallestFirst').map(({ town }) => readMetric(metric, town)?.value);
    const collected = largestFirst.filter((value) => value !== undefined);

    expect(largestFirst).toHaveLength(towns.length);
    expect(collected).toEqual([...collected].sort((first, second) => second - first));
    expect(smallestFirst.filter((value) => value !== undefined)).toEqual([...collected].reverse());
  });

  it('puts towns without the figure last in both directions', () => {
    const [first, ...others] = towns;
    const withoutPrice = { ...first, typicalHome: { ...first.typicalHome, averageSalePrice: null } };

    for (const direction of ['largestFirst', 'smallestFirst'] as const) {
      const ranked = rankTowns([withoutPrice, ...others], 'averageSalePrice', direction);

      const missing = ranked.slice(ranked.findIndex(({ value }) => value === null));

      expect(missing.every(({ value }) => value === null)).toBe(true);
      expect(missing.map(({ town }) => town.key)).toContain(withoutPrice.key);
    }
  });

  it('says "at least" only for budget figures of towns whose budget is missing', () => {
    const missing = towns.filter((town) => town.budget === null);

    for (const { value } of rankTowns(missing, 'combinedBudgetTotal', 'largestFirst')) {
      expect(value).toMatch(/^at least \$/);
    }

    for (const { value } of rankTowns(missing, 'population', 'largestFirst')) {
      expect(value).not.toMatch(/at least/);
    }
  });
});

describe('townSortMetric', () => {
  it('recognizes only the figures in the menu', () => {
    expect(townSortMetric('population')).toBe('population');
    expect(townSortMetric('name')).toBeNull();
  });
});
