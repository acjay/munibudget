import { describe, expect, it } from 'vitest';

import { costPerResident } from '../src/budget/townComparison.ts';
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
