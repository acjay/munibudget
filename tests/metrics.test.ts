import { describe, expect, it } from 'vitest';

import { FLOW_SOURCES, SPENDING_BODIES } from '../src/budget/localFlow.ts';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';
import { metricFor, readMetric, type MetricId } from '../src/metrics/metrics.ts';

const towns = parseTowns(townsJson);

/** Every metric the page can open, for the categories that appear in the data. */
const ALL_METRIC_IDS: MetricId[] = [
  'population',
  'schoolBudgetTotal',
  'townBudgetTotal',
  'countyLevyTotal',
  'studentCount',
  'residentialTaxTotal',
  'specialDistrictsTotal',
  'condominiumsInLargeComplexes',
  'netDebt',
  'spendingPerResident',
  'propertyTaxPerResident',
  'residentialShareOfSpending',
  ...FLOW_SOURCES.map((source): MetricId => `flowSource:${source}`),
  ...SPENDING_BODIES.map((body): MetricId => `body:${body}`),
  'studentShareOfResidents',
  'schoolSpendingPerStudent',
  'stateCostPerPupil',
  'schoolCountedPerStudent',
  'schoolOtherPerStudent',
  ...towns.flatMap((town) => town.schools.spending.map((line): MetricId => `schoolCategory:${line.category}`)),
  'townResidentialShare',
  ...towns.flatMap((town) =>
    (town.budget?.appropriations ?? []).map((line): MetricId => `townCategory:${line.category}`),
  ),
  'housingShareOfTaxBase',
  'homesShareOfHousingTax',
  'apartmentsShareOfHousingTax',
  'homesShareOfResidents',
  'apartmentsShareOfResidents',
  'homesTaxPerResident',
  'apartmentsTaxPerResident',
  'levyPerResident',
  'levyShare:schools',
  'levyShare:town',
  'levyShare:county',
  'levyShare:library',
  'levyShareTownAndLibrary',
  'averageHomeBill',
  'averageSalePrice',
  'effectiveTaxRate',
  'taxBasePerResident',
  'debtShareOfValue',
];

describe('metrics', () => {
  it('reads every metric for every town as a finite number with a year and sources, or as not collected', () => {
    for (const id of ALL_METRIC_IDS) {
      const metric = metricFor(id);
      expect(metric.id).toBe(id);
      expect(metric.name.length).toBeGreaterThan(0);
      expect(metric.definition.length).toBeGreaterThan(0);

      for (const town of towns) {
        const reading = readMetric(id, town);
        if (reading === null) {
          continue;
        }

        expect(Number.isFinite(reading.value), `${id} for ${town.place}`).toBe(true);
        expect(reading.year.length).toBeGreaterThan(0);
        expect(reading.sources.length).toBeGreaterThan(0);
      }
    }
  });

  it('adds the three bodies up to spending per resident, and the sources too', () => {
    for (const town of towns) {
      const total = readMetric('spendingPerResident', town)?.value ?? 0;
      const bodies = SPENDING_BODIES.reduce((sum, body) => sum + (readMetric(`body:${body}`, town)?.value ?? 0), 0);
      const sources = FLOW_SOURCES.reduce(
        (sum, source) => sum + (readMetric(`flowSource:${source}`, town)?.value ?? 0),
        0,
      );

      expect(bodies).toBeCloseTo(total, 6);
      expect(sources).toBeCloseTo(total, 6);
    }
  });

  it('reads a town without a budget as not collected for its budget categories, not as zero', () => {
    const withoutBudget = towns.find((town) => town.budget === null);
    expect(withoutBudget).toBeDefined();
    if (withoutBudget) {
      expect(readMetric('townCategory:police', withoutBudget)).toBeNull();
      expect(readMetric('townResidentialShare', withoutBudget)).toBeNull();
    }
  });

  it('throws for an id that names no metric', () => {
    expect(() => metricFor('noSuchMetric' as MetricId)).toThrow();
  });
});
