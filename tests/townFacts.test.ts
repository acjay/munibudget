/** Tests for reading a town's summary file, and the figures worked out from it, on Metuchen's. */

import { describe, expect, it } from 'vitest';

import {
  averageHomeShareOfLevy,
  distinctSources,
  residentialShareOfTaxBase,
  residentialShareOfTownBudget,
} from '../src/budget/townFigures.ts';
import { parseTownFacts } from '../src/data/townFacts.ts';
import metuchenSummary from '../src/data/towns/metuchen.json';

const facts = parseTownFacts(metuchenSummary);

/** How far apart two dollar figures may be and still agree, allowing for rounding in the sources. */
const DOLLAR_TOLERANCE = 1;

describe('Metuchen’s summary file', () => {
  it('reads, with percentages turned into fractions', () => {
    expect(facts.townName).toBe('Metuchen Borough');
    expect(facts.taxBaseShares.homes).toBeCloseTo(0.796);
    expect(facts.typicalHome.effectiveRate.value).toBeCloseTo(0.02462);
  });

  it('has tax base shares that add up to the whole, to the rounding of its percentages', () => {
    const shares = facts.taxBaseShares;
    const total = shares.homes + shares.apartments + shares.businesses + shares.vacantLand + shares.farms;

    expect(Math.abs(total - 1)).toBeLessThan(0.002);
  });

  it('agrees with itself: the average bill is the average assessment times the tax rate', () => {
    const home = facts.typicalHome;
    const bill = (home.averageAssessment.value * home.taxRatePer100.value) / 100;

    expect(Math.abs(bill - home.averageBill.value)).toBeLessThan(DOLLAR_TOLERANCE);
  });

  it('gives the years each measure comes from, oldest first', () => {
    expect(facts.equalizedValuePerResident.map((figure) => figure.year)).toEqual([2022, 2024, 2025]);
  });

  it('refuses a file with a missing field, and names the field', () => {
    const { town, ...withoutTown } = metuchenSummary;

    expect(town).toBeDefined();
    expect(() => parseTownFacts(withoutTown)).toThrow(/town/);
  });
});

describe('figures worked out from a town’s facts', () => {
  it('gives the average home’s share of a levy as its assessment over all taxable value', () => {
    expect(averageHomeShareOfLevy(facts)).toBeCloseTo(189_842 / 1_096_817_600);
  });

  it('counts homes and apartments as housing', () => {
    expect(residentialShareOfTaxBase(facts)).toBeCloseTo(0.852);
  });

  it('gives the town budget’s share paid by housing as its levy times housing’s share, over the budget', () => {
    expect(residentialShareOfTownBudget(facts)).toBeCloseTo((19_661_931.19 * 0.852) / 31_139_702.52);
  });

  it('lists each source once, leaving out ones that point back to an earlier source', () => {
    const figure = { value: 1, year: 2024 };

    expect(
      distinctSources([
        { ...figure, source: 'Bill report' },
        { ...figure, source: 'same file' },
        { ...figure, source: 'Bill report' },
        { ...figure, source: 'Rate report' },
      ]),
    ).toEqual(['Bill report', 'Rate report']);
  });
});
