/** Tests for the figures worked out from a town's data, on the mock Metuchen data. */

import { describe, expect, it } from 'vitest';

import {
  averageBillByLevy,
  averageHomeShare,
  costToAverageHome,
  municipalBudget,
  totalOf,
} from '../src/budget/derive.ts';
import { MOCK_METUCHEN } from '../src/data/mock/metuchen.ts';

describe('the mock data', () => {
  it('balances its municipal budget, as state law requires', () => {
    expect(totalOf(MOCK_METUCHEN.municipalRevenues)).toBe(totalOf(MOCK_METUCHEN.municipalSpending));
  });

  it('levies the same town share in the tax and in the budget', () => {
    const municipalLevy = MOCK_METUCHEN.levies.find((levy) => levy.category === 'municipal')?.amount;
    const budgetedTax = MOCK_METUCHEN.municipalRevenues.find((line) => line.category === 'propertyTax')?.amount;

    expect(municipalLevy).toBe(budgetedTax);
  });
});

describe('averageBillByLevy', () => {
  it('splits the bill in the same proportions as the levies', () => {
    const bill = averageBillByLevy(MOCK_METUCHEN);
    const share = averageHomeShare(MOCK_METUCHEN);

    expect(totalOf(bill)).toBeCloseTo(totalOf(MOCK_METUCHEN.levies) * share);
    expect(bill[0].amount / totalOf(bill)).toBeCloseTo(MOCK_METUCHEN.levies[0].amount / totalOf(MOCK_METUCHEN.levies));
  });

  it('refuses a town with no taxable value', () => {
    expect(() => averageBillByLevy({ ...MOCK_METUCHEN, assessedValueByClass: [] })).toThrow(/no taxable value/);
  });
});

describe('costToAverageHome', () => {
  it('charges the average home its share of the cost', () => {
    expect(costToAverageHome(MOCK_METUCHEN, 4_284_000)).toBeCloseTo(560);
  });
});

describe('municipalBudget', () => {
  it('sets aside grants and the spending they pay for together, so the budget still balances', () => {
    const withoutGrants = municipalBudget(MOCK_METUCHEN, false);

    expect(withoutGrants.municipalRevenues.some((line) => line.category === 'grants')).toBe(false);
    expect(withoutGrants.municipalSpending.some((line) => line.category === 'grantFundedPrograms')).toBe(false);
    expect(totalOf(withoutGrants.municipalRevenues)).toBe(totalOf(withoutGrants.municipalSpending));
  });
});
