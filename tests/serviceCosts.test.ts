import { describe, expect, it } from 'vitest';

import {
  isPayer,
  serviceCost,
  serviceDetails,
  USE_GROUPS,
  type CostBasis,
  type ServiceScope,
} from '../src/budget/serviceCosts.ts';
import { APPROPRIATION_LABELS, SCHOOL_SPENDING_LABELS } from '../src/budget/labels.ts';
import { costPerResident } from '../src/budget/townComparison.ts';
import { TOWNS } from '../src/data/towns.ts';
import { readMetric } from '../src/metrics/metrics.ts';

const VIEWS: [ServiceScope, CostBasis][] = [
  ['all', 'resident'],
  ['schools', 'resident'],
  ['schools', 'student'],
  ['town', 'resident'],
  ['county', 'resident'],
];

/** The most that rounding can make two equal amounts differ by, in dollars. */
const ROUNDING = 0.02;

const sum = (amounts: number[]): number => amounts.reduce((total, amount) => total + amount, 0);

describe('serviceCost', () => {
  it('splits into the same total both ways, and each part into its details, for every town', () => {
    const mismatches: string[] = [];
    for (const town of TOWNS) {
      for (const [scope, basis] of VIEWS) {
        const cost = serviceCost(town, scope, basis);
        if (!cost) {
          continue;
        }

        const name = `${town.key}, ${scope} per ${basis}`;
        if (
          Math.abs(sum(Object.values(cost.byPayer)) - cost.total) > ROUNDING ||
          Math.abs(sum(Object.values(cost.byUse)) - cost.total) > ROUNDING
        ) {
          mismatches.push(name);
        }

        for (const [part, amount] of Object.entries({ ...cost.byPayer, ...cost.byUse })) {
          const details = serviceDetails(town, scope, basis, part);
          if (
            amount < -ROUNDING ||
            (details && Math.abs(sum(details.map((detail) => detail.amount)) - amount) > ROUNDING)
          ) {
            mismatches.push(`${name}, ${part}`);
          }
        }
      }
    }

    expect(mismatches).toEqual([]);
  });

  it('gives each body the same cost as all the services together do, by who pays', () => {
    for (const town of TOWNS) {
      const all = costPerResident(town);
      for (const scope of ['schools', 'town', 'county'] as const) {
        expect(serviceCost(town, scope, 'resident')?.total, `${town.key}, ${scope}`).toBeCloseTo(all.byBody[scope], 1);
      }
    }
  });

  it('agrees with the metrics that the page shows beside it', () => {
    for (const town of TOWNS) {
      const schools = serviceCost(town, 'schools', 'resident')!;
      const perStudent = serviceCost(town, 'schools', 'student');
      expect(perStudent?.total ?? null, town.key).toEqual(
        perStudent && expect.closeTo(readMetric('schoolSpendingPerStudent', town)!.value, 1),
      );
      expect(perStudent === null).toBe(readMetric('schoolSpendingPerStudent', town) === null);
      expect(schools.byPayer.homes / schools.total, town.key).toBeCloseTo(
        readMetric('schoolsResidentialShare', town)!.value,
        4,
      );

      for (const [scope, basis] of VIEWS) {
        for (const { key } of scope === 'all' ? [] : USE_GROUPS[scope]) {
          for (const detail of serviceDetails(town, scope, basis, key) ?? []) {
            if (detail.metric) {
              expect(readMetric(detail.metric, town)?.value, `${town.key}, ${detail.metric}`).toBeCloseTo(
                detail.amount,
                1,
              );
            }
          }
        }
      }

      const county = serviceCost(town, 'county', 'resident')!;
      if (county.total > 0) {
        expect(county.byPayer.homes / county.total, town.key).toBeCloseTo(
          readMetric('housingShareOfTaxBase', town)!.value,
          2,
        );
      }
    }
  });

  it('puts every category of a budget in one group, whose key is not also a payer', () => {
    expect(USE_GROUPS.schools.flatMap((group) => group.categories).sort()).toEqual(
      Object.keys(SCHOOL_SPENDING_LABELS).sort(),
    );
    expect(USE_GROUPS.town.flatMap((group) => group.categories).sort()).toEqual(
      Object.keys(APPROPRIATION_LABELS).sort(),
    );
    expect(
      Object.values(USE_GROUPS)
        .flat()
        .filter((group) => isPayer(group.key)),
    ).toEqual([]);
  });
});
