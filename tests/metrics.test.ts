import { describe, expect, it } from 'vitest';

import { FLOW_SOURCES, SPENDING_BODIES } from '../src/budget/localFlow.ts';
import { schoolCost } from '../src/budget/townFigures.ts';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';
import { metricFor, readMetric, type MetricId, type NumberMetricId } from '../src/metrics/metrics.ts';

const towns = parseTowns(townsJson);

/** Every metric the page can open, for the categories that appear in the data. */
const ALL_METRIC_IDS: NumberMetricId[] = [
  'population',
  'landArea',
  'populationDensity',
  'combinedBudgetTotal',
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
  ...FLOW_SOURCES.map((source): NumberMetricId => `flowSource:${source}`),
  ...SPENDING_BODIES.map((body): NumberMetricId => `body:${body}`),
  'studentShareOfResidents',
  'schoolSpendingPerStudent',
  'stateCostPerPupil',
  'schoolCountedPerStudent',
  'schoolOtherPerStudent',
  ...new Set(
    towns.flatMap((town) =>
      (town.schools?.spending ?? []).map((line): NumberMetricId => `schoolCategory:${line.category}`),
    ),
  ),
  'schoolsResidentialShare',
  'townResidentialShare',
  ...new Set(
    towns.flatMap((town) =>
      (town.budget?.appropriations ?? []).map((line): NumberMetricId => `townCategory:${line.category}`),
    ),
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

  it('adds the bodies up to spending per resident, and the sources too', () => {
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

  it('adds the local budgets up to the combined total, which is spending per resident plus improvement districts', () => {
    for (const town of towns) {
      const combined = readMetric('combinedBudgetTotal', town)?.value ?? 0;
      const districts = readMetric('specialDistrictsTotal', town)?.value ?? 0;
      const townAmount = readMetric('townBudgetTotal', town)?.value ?? town.levy.town + town.levy.library;
      const perResident = readMetric('spendingPerResident', town)?.value ?? 0;

      expect(combined).toBeCloseTo(schoolCost(town) + townAmount + town.levy.county + districts, 2);
      const improvement = town.levy.districts
        .filter((district) => district.kind === 'improvement')
        .reduce((total, district) => total + district.levy, 0);
      expect(Math.abs((combined - improvement) / town.population.value - perResident), town.place).toBeLessThan(0.01);
    }
  });

  it('compares the type of municipality and the county, which are words', () => {
    const type = metricFor('municipalityType');
    const county = metricFor('county');
    if (type.kind !== 'trait' || county.kind !== 'trait') {
      throw new Error('The type and the county should be traits.');
    }

    const [edison, highlandPark] = ['edison', 'highland-park'].map((key) => towns.find((town) => town.key === key)!);

    expect(type.read(edison).value).toBe('Township');
    expect(type.read(highlandPark).value).toBe('Borough');
    expect(county.read(edison).value).toBe('Middlesex County');
    expect(type.summarize({ town: highlandPark, matching: 3, shown: 6 })).toBe(
      'Highland Park is one of 3 boroughs among the 6 towns shown.',
    );
    expect(county.summarize({ town: highlandPark, matching: 6, shown: 6 })).toBe(
      'All 6 towns shown are in Middlesex County.',
    );
  });

  it('throws for an id that names no metric', () => {
    expect(() => metricFor('noSuchMetric' as MetricId)).toThrow();
  });
});
