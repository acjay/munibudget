import { describe, expect, it } from 'vitest';

import { costDetails, type CostPart } from '../src/budget/costDetails.ts';
import { SPENDING_BODIES } from '../src/budget/localFlow.ts';
import { costPerResident, PAYERS } from '../src/budget/townComparison.ts';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';
import { metricFor } from '../src/metrics/metrics.ts';

const towns = parseTowns(townsJson);
const PARTS: CostPart[] = [...PAYERS, ...SPENDING_BODIES];

/** Enough digits after the decimal point to tell a rounding error from a missing amount. */
const DIGITS = 2;

describe('costDetails', () => {
  it('add up to the part, for every part of every town whose budgets are collected', () => {
    const mismatches: string[] = [];
    for (const town of towns) {
      const cost = costPerResident(town);
      const amounts: Record<CostPart, number> = { ...cost.byPayer, ...cost.byBody };
      for (const part of PARTS) {
        const details = costDetails(town, part);
        const sum = details?.reduce((total, detail) => total + detail.amount, 0);
        if (sum !== undefined && Math.abs(sum - amounts[part]) > 10 ** -DIGITS) {
          mismatches.push(`${town.place}, ${part}: ${sum} is not ${amounts[part]}`);
        }
      }
    }

    expect(mismatches).toEqual([]);
  });

  it('agree with the metrics that they open', () => {
    const metuchen = towns.find((town) => town.key === 'metuchen')!;
    for (const detail of PARTS.flatMap((part) => costDetails(metuchen, part) ?? [])) {
      if (detail.metric) {
        expect(metricFor(detail.metric).read(metuchen)?.value, detail.metric).toBeCloseTo(detail.amount, DIGITS);
      }
    }
  });

  it('are missing only for a budget that is not collected', () => {
    for (const town of towns) {
      expect(costDetails(town, 'town') === null, town.place).toBe(town.budget === null);
      expect(costDetails(town, 'schools') === null, town.place).toBe(town.schools === null);
    }
  });

  it('have a different key each, so that none hides another', () => {
    for (const town of towns) {
      for (const part of PARTS) {
        const keys = (costDetails(town, part) ?? []).map((detail) => detail.key);
        expect(new Set(keys).size, `${town.place}, ${part}`).toBe(keys.length);
      }
    }
  });

  it('keep apart the money that a district passes on to its schools, whose use is not known', () => {
    const perthAmboy = towns.find((town) => town.key === 'perth-amboy')!;
    const details = costDetails(perthAmboy, 'schools')!;

    expect(details[0].key).toBe('schoolBudgets');
    expect(metricFor('schoolCategoryPerResident:instruction').read(perthAmboy)?.caveat).toContain('too low');
    expect(metricFor('schoolCategoryPerResident:transportation').read(perthAmboy)?.caveat ?? '').not.toContain(
      'too low',
    );
  });
});
