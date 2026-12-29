import { describe, expect, it } from 'vitest';

import { serviceCost, serviceDetails, type ServiceScope } from '../src/budget/serviceCosts.ts';
import { TOWNS } from '../src/data/towns.ts';
import {
  costFigureOf,
  costMetricId,
  costMetricIds,
  totalMetricId,
  type CostMeasure,
} from '../src/metrics/costMetrics.ts';
import { metricFor, readMetric } from '../src/metrics/metrics.ts';

/** Every view of the stacked bars: the services, and what they are measured in. */
const VIEWS: [ServiceScope, CostMeasure][] = [
  ['all', 'resident'],
  ['all', 'household'],
  ['all', 'share'],
  ['schools', 'resident'],
  ['schools', 'household'],
  ['schools', 'student'],
  ['schools', 'share'],
  ['town', 'resident'],
  ['town', 'household'],
  ['town', 'share'],
  ['county', 'resident'],
  ['county', 'household'],
  ['county', 'share'],
];

/** The most that rounding can make a figure on the page and its metric differ by, in dollars. */
const DOLLAR_ROUNDING = 0.02;

/** The same for shares, as a fraction. */
const SHARE_ROUNDING = 0.0002;

describe('the metrics of the stacked bars', () => {
  it('have the value of the number that opens them, for every number of every town', () => {
    const mismatches: string[] = [];
    for (const town of TOWNS) {
      for (const [scope, measure] of VIEWS) {
        const basis = measure === 'share' ? 'resident' : measure;
        const cost = serviceCost(town, scope, basis);
        if (!cost || cost.total === 0) {
          continue;
        }

        const divisor = measure === 'share' ? cost.total : 1;
        const rounding = measure === 'share' ? SHARE_ROUNDING : DOLLAR_ROUNDING;

        /** Compares a number on the page with the metric that it opens. */
        const check = (part: string, detail: string | null, amount: number): void => {
          const id = costMetricId({ scope, measure, part, detail });
          const value = readMetric(id, town)?.value;
          if (value === undefined || Math.abs(value - amount / divisor) > rounding) {
            mismatches.push(
              `${town.key}, ${scope} ${measure} ${part} ${detail}: ${id} is ${value}, not ${amount / divisor}`,
            );
          }
        };

        const total = readMetric(totalMetricId(scope, basis), town)?.value ?? 0;
        if (Math.abs(total - cost.total) > DOLLAR_ROUNDING) {
          mismatches.push(`${town.key}, ${scope} ${measure}: ${total} is not ${cost.total}`);
        }

        for (const [part, amount] of Object.entries({ ...cost.byPayer, ...cost.byUse })) {
          if (amount <= 0) {
            continue;
          }

          check(part, null, amount);

          // A town's special districts have names of their own, so each one opens the figure for all of them.
          for (const detail of part === 'districts' ? [] : (serviceDetails(town, scope, basis, part) ?? [])) {
            check(part, detail.key, detail.amount);
          }
        }
      }
    }

    expect(mismatches.slice(0, 20)).toEqual([]);
  });

  it('spread the same cost over households as over residents', () => {
    const metuchen = TOWNS.find((town) => town.key === 'metuchen')!;
    const households = readMetric('householdCount', metuchen)!.value;
    const perHousehold = serviceCost(metuchen, 'all', 'household')!.total;

    expect(perHousehold * households).toBeCloseTo(
      serviceCost(metuchen, 'all', 'resident')!.total * metuchen.population.value,
      0,
    );
  });

  it('warn about a town where many residents live in dormitories or nursing homes', () => {
    const rockleigh = TOWNS.find((town) => town.key === 'rockleigh')!;
    const metuchen = TOWNS.find((town) => town.key === 'metuchen')!;

    expect(readMetric(totalMetricId('all', 'household'), rockleigh)?.caveat).toContain('not households');
    expect(readMetric(totalMetricId('all', 'household'), metuchen)?.caveat ?? '').not.toContain('not households');
  });

  it('share the metrics that the site already has', () => {
    const figure = { scope: 'town', measure: 'resident', part: 'safety', detail: 'police' } as const;

    expect(costMetricId(figure)).toBe('townCategory:police');
    expect(costMetricId({ ...figure, measure: 'share' })).toBe('cost:town:share:safety:police');
    expect(costMetricId({ scope: 'all', measure: 'resident', part: 'homes', detail: null })).toBe(
      'flowSource:residential',
    );
  });

  it('have an id that reads back as the same figure, and a name of their own', () => {
    const ids = costMetricIds();
    for (const id of ids) {
      expect(costMetricId(costFigureOf(id.slice('cost:'.length)))).toBe(id);
    }

    expect(new Set(ids.map((id) => metricFor(id).name)).size).toBe(ids.length);
  });
});
