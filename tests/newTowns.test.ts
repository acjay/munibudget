/**
 * Tests for towns that are not like the first six: with sections missing, sharing a school district, or
 * with an error in their file. Each is made up, from Metuchen's file in the data repository.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { describeChanges, hasChanges } from '../scripts/data-changes.ts';
import { bodyPerResident, buildLocalFlow } from '../src/budget/localFlow.ts';
import { combinedLocalBudget, isMissingBudget, schoolCost } from '../src/budget/townFigures.ts';
import { nearestTowns } from '../src/data/nearestTowns.ts';
import { townsFromSnapshot, type TownsRead } from '../src/data/snapshot.ts';
import { parseTowns, type TownFacts } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';
import { absenceOf, allMetricIds, formatReading, metricFor, readMetric } from '../src/metrics/metrics.ts';

const PULLED = 'data/pulled';
const METUCHEN_FILE = `${PULLED}/data/munibudget/Metuchen-latest-finances-munibudget.json`;

/** The made-up town's state code, which is Edison's, because the table of municipalities must have it. */
const MADE_UP_CODE = '1205';

/** The most residents of a town that the Census may publish no median income for. */
const SMALL_TOWN_POPULATION = 1000;

/** A share of a district's levy that a made-up town pays. */
const TOWN_SHARE = 0.4;

const metuchenJson = JSON.parse(readFileSync(METUCHEN_FILE, 'utf8'));

/** Reads Metuchen's file and a made-up town's, which is Metuchen's under another name with some sections changed. */
function readWith(changes: Record<string, unknown>): TownsRead {
  const madeUp = {
    ...metuchenJson,
    town: { ...metuchenJson.town, name: 'Madeup Borough', dlgs_code: MADE_UP_CODE },
    ...changes,
  };

  return townsFromSnapshot({
    towns: [metuchenJson, madeUp],
    municipalitiesCsv: readFileSync(`${PULLED}/data/tidy/municipalities.csv`, 'utf8'),
    sourcePaths: JSON.parse(readFileSync(`${PULLED}/sources/source-paths.json`, 'utf8')),
  });
}

/** The made-up town with some sections changed. Fails if the site cannot use its file. */
function madeUpTown(changes: Record<string, unknown>): TownFacts {
  const { towns, leftOut } = readWith(changes);
  expect(leftOut).toEqual([]);

  // The page reads the town back from a file, so check that it can.
  return parseTowns(JSON.parse(JSON.stringify(towns))).find((town) => town.key === 'madeup')!;
}

/** Checks that every figure of a town is finite or not collected. */
function expectReadableMetrics(town: TownFacts): void {
  for (const id of allMetricIds()) {
    const value = metricFor(id).read(town)?.value;

    expect(value === undefined || typeof value === 'string' || Number.isFinite(value), id).toBe(true);
  }
}

describe('a town with sections missing', () => {
  const noBudget = { year: 2025, lines: null };
  const town = madeUpTown({
    budget_revenues: noBudget,
    budget_appropriations: noBudget,
    debt: null,
    debt_detail: undefined,
    condominiums: null,
    school_district: undefined,
  });

  it('counts its property tax for the schools and the town', () => {
    expect(isMissingBudget(town)).toBe(true);
    expect(combinedLocalBudget(town)).toBeCloseTo(
      town.levy.total + town.levy.districts.reduce((sum, district) => sum + district.levy, 0),
    );
    expect(bodyPerResident(buildLocalFlow(town), 'schools')).toBeCloseTo(town.levy.schools / town.population.value);
  });

  it('reads what is missing as not collected, and says so in the totals', () => {
    expectReadableMetrics(town);
    expect(readMetric('schoolBudgetTotal', town)).toBeNull();
    expect(readMetric('condominiumsInLargeComplexes', town)).toBeNull();
    expect(readMetric('combinedBudgetTotal', town)?.caveat).toMatch(/school and town budgets/);
  });
});

describe('a town that shares its school district', () => {
  const district = metuchenJson.school_district;
  const town = madeUpTown({
    school_district: { ...district, town_share: { value: TOWN_SHARE, source: district.source.split(' (')[0] } },
  });

  it('counts only its share of the budget, and the whole district per student', () => {
    const total = town.schools!.total;

    expect(schoolCost(town)).toBeCloseTo(total * TOWN_SHARE);
    expect(bodyPerResident(buildLocalFlow(town), 'schools')).toBeCloseTo((total * TOWN_SHARE) / town.population.value);
    expect(readMetric('schoolSpendingPerStudent', town)?.value).toBeCloseTo(total / town.schools!.enrolled!);
    expect(readMetric('studentShareOfResidents', town)).toBeNull();
    expectReadableMetrics(town);
  });
});

describe('a town whose schools end at grade 8', () => {
  it('says that its older students are not counted', () => {
    const town = madeUpTown({ school_district: { ...metuchenJson.school_district, grades: 'PK-8' } });

    expect(town.schools?.lastGrade).toBe(8);
    expect(readMetric('schoolSpendingPerStudent', town)?.caveat).toMatch(/end at grade 8/);
  });
});

describe('a town whose district runs no schools', () => {
  const { cost_per_pupil_tges: _cost, ...district } = metuchenJson.school_district;
  const enrollment = { 'On Roll Subtotal': { '2025-26_estimate': 0 } };
  const noSchools = { ...district, grades: null, enrollment, no_schools_note: 'The district runs no schools.' };
  const town = madeUpTown({ school_district: noSchools });

  it('counts the district’s budget, and has no figures about students', () => {
    expect(schoolCost(town)).toBeCloseTo(town.schools!.total);
    expect(town.schools!.lastGrade).toBeNull();
    expect(readMetric('schoolSpendingPerStudent', town)).toBeNull();
    expect(absenceOf('schoolSpendingPerStudent', town)).toBe('no schools of its own');
    expectReadableMetrics(town);
  });

  it('is left out if nothing says why it has no grades', () => {
    const { leftOut } = readWith({ school_district: { ...noSchools, no_schools_note: undefined } });

    expect(leftOut[0].reason).toMatch(/no grades/);
  });
});

describe('a town with a regional district for its older students', () => {
  const own = metuchenJson.school_district;
  const source = own.source.split(' (')[0];

  /** The made-up town, paying some share of the regional district's levy. */
  function townPaying(share: number): TownFacts {
    return madeUpTown({
      school_district: { ...own, grades: 'PK-8' },
      regional_school_district: {
        ...own,
        district: 'Madeup Regional',
        grades: '9-12',
        town_share: { value: share, source },
      },
    });
  }

  it('counts its own district, and its share of the regional one', () => {
    const town = townPaying(TOWN_SHARE);
    const cost = town.schools!.total * (1 + TOWN_SHARE);

    expect(schoolCost(town)).toBeCloseTo(cost);
    expect(bodyPerResident(buildLocalFlow(town), 'schools')).toBeCloseTo(cost / town.population.value);
    expect(readMetric('schoolSpendingPerStudent', town)?.caveat).toMatch(/PK–8.*Madeup Regional/);
    expect(readMetric('schoolBudgetTotal', town)?.caveat).toContain('40% of Madeup Regional');
    expectReadableMetrics(town);
  });

  it('can pay none of the regional levy', () => {
    const town = townPaying(0);

    expect(schoolCost(town)).toBeCloseTo(town.schools!.total);
    expectReadableMetrics(town);
  });
});

describe('a town where no home is taxed on its own', () => {
  const typicalHome = metuchenJson.taxes_for_a_typical_home;
  const missing = {
    average_residential_tax_bill: { value: null },
    average_assessment: { value: null },
    average_sales_price: { value: null },
  };

  it('has a note in place of the average bill', () => {
    const town = madeUpTown({ taxes_for_a_typical_home: { ...typicalHome, ...missing, note: 'No home is taxed.' } });

    expect(town.typicalHome).toMatchObject({ averageBill: null, shareOfLevy: null, note: 'No home is taxed.' });
    expect(readMetric('averageHomeBill', town)).toBeNull();
    expect(absenceOf('averageHomeBill', town)).toBe('no homes taxed on their own');
    expectReadableMetrics(town);
  });

  it('is left out if nothing says why it has none', () => {
    expect(readWith({ taxes_for_a_typical_home: { ...typicalHome, ...missing } }).leftOut).toHaveLength(1);
  });
});

describe('a town whose file has something the site does not know', () => {
  const district = { name: 'Lake District #1', levy: 1000 };
  const account = { description: 'Something New', account: '11-999-999', amount_2025_26: 0 };
  const { school_district: schools, levy_split: levy } = metuchenJson;
  const read = readWith({
    levy_split: { ...levy, special_and_fire_districts: [district] },
    school_district: { ...schools, spending_lines: [...schools.spending_lines, account] },
  });

  it('is shown, with the item counted as other, and reported', () => {
    const town = read.towns.find((candidate) => candidate.key === 'madeup')!;
    const metuchen = read.towns.find((candidate) => candidate.key === 'metuchen')!;

    expect(read.leftOut).toEqual([]);
    expect(town.levy.districts).toEqual([{ ...district, kind: 'other' }]);
    expect(town.schools!.total).toBeCloseTo(metuchen.schools!.total);
    expect(combinedLocalBudget(town)).toBeCloseTo(
      schoolCost(town) + town.budget!.total + town.levy.county + district.levy,
    );
    expect(read.unknown.map(({ item }) => item)).toEqual([
      { kind: 'school account', name: '11-999-999 Something New' },
      { kind: 'special district', name: 'Lake District #1' },
    ]);
  });
});

describe('a town whose file has an error', () => {
  const read = readWith({ levy_split: { year: 2025 } });

  it('is left out, with the reason, and the other towns stay', () => {
    expect(read.towns.map((town) => town.key)).toEqual(['metuchen']);
    expect(read.leftOut).toEqual([
      {
        name: 'Madeup Borough, Middlesex County',
        stateCode: MADE_UP_CODE,
        reason: expect.stringContaining('levy_split'),
      },
    ]);
  });

  it('is reported with the changes, and more strongly if the site shows it now', () => {
    const rest = { municipalities: [], sources: [] };
    const before = { data: { towns: readWith({}).towns, ...rest }, budgetLines: {}, leftOut: [], unknown: [] };
    const without = { data: { towns: read.towns, ...rest }, budgetLines: {}, leftOut: [], unknown: [] };
    const after = { ...without, leftOut: read.leftOut };

    expect(hasChanges(without, after)).toBe(true);
    expect(hasChanges(after, after)).toBe(false);
    expect(describeChanges(without, after)).toMatch(/Madeup Borough/);
    expect(describeChanges(without, after)).not.toMatch(/would remove it/);
    expect(describeChanges(before, after)).toMatch(/would remove it/);
  });

  it('stops the build if no town can be used', () => {
    const files = { towns: [{}], municipalitiesCsv: 'muni_code,name,county,land_area_sq_mi', sourcePaths: [] };

    expect(() => townsFromSnapshot(files)).toThrow(/None of the towns/);
  });
});

describe('a town with notes on its data', () => {
  it('shows a note on a topic the site does not know, rather than leaving the town out', () => {
    const text = 'The library closed in 2024.';
    const town = madeUpTown({ data_notes: [{ topic: 'library', kind: 'context', importance: 'major', text }] });

    expect(town.dataNotes).toEqual([{ topic: 'other', importance: 'major', text }]);
  });

  it('reads a file from before there were notes', () => {
    expect(madeUpTown({ data_notes: undefined }).dataNotes).toEqual([]);
  });
});

describe('nearestTowns', () => {
  /** A town at a point, on the line of longitude through Metuchen. */
  function townAt(key: string, latitude: number | null): TownFacts {
    return { ...madeUpTown({}), key, location: latitude === null ? null : { latitude, longitude: -74.36 } };
  }

  const towns = [townAt('far', 41), townAt('unknown', null), townAt('near', 40.6), townAt('focal', 40.54)];

  it('gives the nearest first, without the town itself, and those with no location last', () => {
    expect(nearestTowns(towns[3], towns, 5).map((town) => town.key)).toEqual(['near', 'far', 'unknown']);
    expect(nearestTowns(towns[3], towns, 1).map((town) => town.key)).toEqual(['near']);
  });
});

describe('towns outside Middlesex County', () => {
  const towns = parseTowns(townsJson);

  it('tells apart two towns with the same name in the same county', () => {
    const chathams = towns.filter((town) => town.place.startsWith('Chatham'));

    expect(chathams.map((town) => town.key).sort()).toEqual(['chatham-borough', 'chatham-township']);
    expect(new Set(chathams.map((town) => town.place)).size).toBe(2);
  });

  it('adds the county only to the names of towns that share theirs with another', () => {
    const names = towns.filter((town) => town.place.startsWith('Washington')).map(({ key, place }) => [key, place]);

    expect(names).toEqual([
      ['washington-township-burlington', 'Washington Township (Burlington)'],
      ['washington-township-gloucester', 'Washington Township (Gloucester)'],
      ['washington-township-morris', 'Washington Township (Morris)'],
    ]);
    expect(new Set(towns.map((town) => town.place)).size).toBe(towns.length);
  });

  it('keeps “City” in the names of places that have it', () => {
    expect(towns.find((town) => town.key === 'jersey-city')).toMatchObject({ place: 'Jersey City', kind: 'city' });
    expect(towns.find((town) => town.key === 'newark')).toMatchObject({ place: 'Newark', kind: 'city' });
  });

  it('says "over" for a median income above the most that the Census Bureau reports', () => {
    const millburn = towns.find((town) => town.key === 'millburn')!;
    const metric = metricFor('medianHouseholdIncome');

    expect(formatReading(metric, readMetric('medianHouseholdIncome', millburn)!)).toBe('over $250,000');
  });

  it('reads every kind of income for every town', () => {
    for (const town of towns) {
      // The Census publishes no income for some of the smallest towns.
      const isSmall = town.population.value < SMALL_TOWN_POPULATION;
      for (const id of ['medianHouseholdIncome', 'medianFamilyIncome', 'incomePerCapita'] as const) {
        expect(readMetric(id, town)?.value ?? (isSmall ? 1 : 0), `${town.place}, ${id}`).toBeGreaterThan(0);
      }
    }
  });
});
