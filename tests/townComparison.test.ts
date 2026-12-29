import { describe, expect, it } from 'vitest';

import {
  averageCost,
  canExplainGap,
  costPerResident,
  explainGap,
  PAYERS,
  type CostPerResident,
} from '../src/budget/townComparison.ts';
import { nearestTowns } from '../src/data/nearestTowns.ts';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';
import { metricFor, type NumberMetricId } from '../src/metrics/metrics.ts';

const towns = parseTowns(townsJson);
const metuchen = towns.find((town) => town.key === 'metuchen')!;

/** Enough digits after the decimal point to tell a rounding error from a missing amount. */
const CENTS_DIGITS = 4;

/** The sum of a split's amounts. */
function sumOf(amounts: Record<string, number>): number {
  return Object.values(amounts).reduce((sum, amount) => sum + amount, 0);
}

/** Two towns' costs, with round amounts. */
const FIRST: CostPerResident = {
  total: 100,
  byPayer: { homes: 60, businesses: 20, stateAid: 10, other: 10 },
  byBody: { schools: 70, town: 20, county: 10, districts: 0 },
};
const SECOND: CostPerResident = {
  total: 90,
  byPayer: { homes: 30, businesses: 20, stateAid: 35, other: 5 },
  byBody: { schools: 50, town: 30, county: 10, districts: 0 },
};

describe('costPerResident', () => {
  it('splits the same total by payer and by body, without a negative amount, for every town', () => {
    for (const town of towns) {
      const cost = costPerResident(town);
      expect(sumOf(cost.byPayer), town.place).toBeCloseTo(cost.total, CENTS_DIGITS);
      expect(sumOf(cost.byBody), town.place).toBeCloseTo(cost.total, CENTS_DIGITS);
      expect(
        Math.min(...Object.values(cost.byPayer), ...Object.values(cost.byBody)),
        town.place,
      ).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it('agrees with the figures that the drawer shows', () => {
    const cost = costPerResident(metuchen);
    const read = (id: NumberMetricId): number => metricFor(id).read(metuchen)!.value;

    expect(cost.total).toBeCloseTo(read('spendingPerResident'), CENTS_DIGITS);
    expect(cost.byPayer.homes).toBeCloseTo(read('flowSource:residential'), CENTS_DIGITS);
    expect(cost.byPayer.stateAid).toBeCloseTo(read('flowSource:stateAid'), CENTS_DIGITS);
    expect(cost.byBody.schools).toBeCloseTo(read('body:schools'), CENTS_DIGITS);
    expect(cost.byPayer.homes / cost.total).toBeCloseTo(read('residentialShareOfSpending'), CENTS_DIGITS);
  });
});

describe('explainGap', () => {
  it('turns differences into steps, largest first, without a factor that neither town has', () => {
    const gap = explainGap(FIRST, SECOND);

    expect(gap.homes).toBe(30);
    expect(gap.total).toBe(10);
    expect(gap.steps.map((step) => [step.factor, step.effect])).toEqual([
      ['stateAid', 25],
      ['schools', 20],
      ['town', -10],
      ['other', -5],
      ['businesses', 0],
      ['county', 0],
    ]);
  });

  it('has steps that add up to the gap, for every town and its nearest ones, and their average', () => {
    for (const town of towns.filter(canExplainGap)) {
      const costs = nearestTowns(town, towns, 10).filter(canExplainGap).map(costPerResident);
      for (const other of costs.length > 0 ? [...costs, averageCost(costs)] : []) {
        const gap = explainGap(costPerResident(town), other);
        const effects = gap.steps.reduce((sum, step) => sum + step.effect, 0);
        expect(effects, town.place).toBeCloseTo(gap.homes, CENTS_DIGITS);
      }
    }
  });
});

describe('averageCost', () => {
  it('counts each town the same', () => {
    const average = averageCost([FIRST, SECOND]);

    expect(average.total).toBe(95);
    expect(PAYERS.map((payer) => average.byPayer[payer])).toEqual([45, 20, 22.5, 7.5]);
  });

  it('refuses to average no towns', () => {
    expect(() => averageCost([])).toThrow('no towns');
  });
});
