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
import { allMetricIds, formatReading, metricFor, readMetric } from '../src/metrics/metrics.ts';

const PULLED = 'data/pulled';
const METUCHEN_FILE = `${PULLED}/data/munibudget/Metuchen-latest-finances-munibudget.json`;

/** A share of a district's levy that a made-up town pays. */
const TOWN_SHARE = 0.4;

const metuchenJson = JSON.parse(readFileSync(METUCHEN_FILE, 'utf8'));

/** Reads Metuchen's file and a made-up town's, which is Metuchen's under another name with some sections changed. */
function readWith(changes: Record<string, unknown>): TownsRead {
  const madeUp = { ...metuchenJson, town: { ...metuchenJson.town, name: 'Madeup Borough' }, ...changes };

  return townsFromSnapshot({
    towns: [metuchenJson, madeUp],
    municipalitiesCsv: readFileSync(`${PULLED}/data/tidy/municipalities.csv`, 'utf8'),
    sourcePathsCsv: readFileSync(`${PULLED}/sources/staging-paths.csv`, 'utf8'),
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

describe('a town whose file has an error', () => {
  const read = readWith({ levy_split: { year: 2025 } });

  it('is left out, with the reason, and the other towns stay', () => {
    expect(read.towns.map((town) => town.key)).toEqual(['metuchen']);
    expect(read.leftOut).toEqual([{ name: 'Madeup Borough', reason: expect.stringContaining('levy_split') }]);
  });

  it('is reported with the changes, and more strongly if the site shows it now', () => {
    const rest = { municipalities: [], sources: [] };
    const before = { data: { towns: readWith({}).towns, ...rest }, leftOut: [] };
    const without = { data: { towns: read.towns, ...rest }, leftOut: [] };
    const after = { ...without, leftOut: read.leftOut };

    expect(hasChanges(without, after)).toBe(true);
    expect(hasChanges(after, after)).toBe(false);
    expect(describeChanges(without, after)).toMatch(/Madeup Borough/);
    expect(describeChanges(without, after)).not.toMatch(/would remove it/);
    expect(describeChanges(before, after)).toMatch(/would remove it/);
  });

  it('stops the build if no town can be used', () => {
    const files = { towns: [{}], municipalitiesCsv: 'muni_code,name,county,land_area_sq_mi', sourcePathsCsv: '' };

    expect(() => townsFromSnapshot(files)).toThrow(/None of the towns/);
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

  it('says "over" for a median income above the most that the Census Bureau reports', () => {
    const millburn = towns.find((town) => town.key === 'millburn')!;
    const metric = metricFor('medianHouseholdIncome');

    expect(formatReading(metric, readMetric('medianHouseholdIncome', millburn)!)).toBe('over $250,000');
  });

  it('reads every kind of income for every town', () => {
    for (const town of towns) {
      for (const id of ['medianHouseholdIncome', 'medianFamilyIncome', 'incomePerCapita'] as const) {
        expect(readMetric(id, town)?.value, `${town.place}, ${id}`).toBeGreaterThan(0);
      }
    }
  });
});
