/** Tests for the town data: the figures in it, and those worked out from them. */

import { describe, expect, it } from 'vitest';

import { BUDGET_ID, buildBudgetFlow, residentialShareOf } from '../src/budget/flows.ts';
import { bodyPerResident, buildLocalFlow, propertyTaxPerResident } from '../src/budget/localFlow.ts';
import {
  groupByStateCost,
  residentialShareOfTaxBase,
  residentialTaxFigures,
  schoolDistrictsOf,
} from '../src/budget/townFigures.ts';
import { parseTowns, type TownFacts } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';

const towns = parseTowns(townsJson);

/** How far apart two dollar figures may be and still agree, allowing for rounding in the sources. */
const DOLLAR_TOLERANCE = 1;

/**
 * How far a district's costs per student may be from the state's own figure, as a fraction of it: for most
 * districts, and for any. The cause of the larger differences is not known: the state may count fewer
 * students, such as without preschool. See G-50 in the data repository's `docs/gaps.md`.
 */
const USUAL_STATE_COST_TOLERANCE = 0.1;
const WIDEST_STATE_COST_TOLERANCE = 0.25;

/** The least share of the districts that must be within the usual tolerance. */
const SHARE_WITHIN_USUAL_TOLERANCE = 0.85;

/** The town with a key, failing the test if there is none. */
function townWithKey(key: string): TownFacts {
  const town = towns.find((candidate) => candidate.key === key);
  if (!town) {
    throw new Error(`No town with key ${key}.`);
  }

  return town;
}

const metuchen = townWithKey('metuchen');

describe('the site’s town data', () => {
  it('has all 25 Middlesex County towns', () => {
    expect(towns.filter((town) => town.county === 'Middlesex')).toHaveLength(25);
  });

  it('has the six Tier 1 towns, each with a name split into place and kind', () => {
    const names = towns.map((town) => `${town.place} ${town.kind}`);

    expect(names).toEqual(
      expect.arrayContaining([
        'Edison township',
        'Highland Park borough',
        'Metuchen borough',
        'Piscataway township',
        'South Plainfield borough',
        'Woodbridge township',
      ]),
    );
  });

  it('gives each body’s levy, adding up to the total levy', () => {
    for (const town of towns) {
      const levy = town.levy;

      expect(Math.abs(levy.schools + levy.county + levy.town + levy.library - levy.total), town.place).toBeLessThan(
        DOLLAR_TOLERANCE,
      );
    }
  });

  it('gives budgets whose revenues and spending each add up to the total', () => {
    for (const town of towns.filter((candidate) => candidate.budget !== null)) {
      const budget = town.budget!;
      const revenues = budget.revenues.reduce((total, line) => total + line.amount, 0);
      const appropriations = budget.appropriations.reduce((total, line) => total + line.amount, 0);

      expect(Math.abs(revenues - budget.total), town.place).toBeLessThan(DOLLAR_TOLERANCE);
      expect(Math.abs(appropriations - budget.total), town.place).toBeLessThan(DOLLAR_TOLERANCE);
    }
  });

  it('leaves out of the county’s levy what state aid pays', () => {
    expect(townWithKey('newark').levy.countyStateAid).toBe(30_000_000);
    expect(metuchen.levy.countyStateAid).toBe(0);
  });

  it('tells a budget as introduced from an adopted one', () => {
    expect(townWithKey('westfield').budget?.introducedNote).toMatch(/as introduced/);
    expect(metuchen.budget?.introducedNote).toBeNull();
  });

  it('falls back to the nearest year with a budget, and leaves out towns with none', () => {
    expect(metuchen.budget?.year).toBe(2025);
    expect(townWithKey('piscataway').budget?.year).toBe(2026);
    expect(townWithKey('woodbridge').budget).toBeNull();
  });

  it('tells the kinds of special districts from their names', () => {
    const kindsOf = (key: string): string[] => townWithKey(key).levy.districts.map((district) => district.kind);

    expect(kindsOf('metuchen')).toEqual(['improvement']);
    expect(kindsOf('edison')).toEqual(['garbage']);
    expect(new Set(kindsOf('woodbridge'))).toEqual(new Set(['fire']));
    expect(kindsOf('harrison')).toEqual(['fire']);
    expect(kindsOf('chester-township')).toEqual(['water']);
    expect(kindsOf('camden')).toEqual(['other']);
    for (const key of ['collingswood', 'elizabeth', 'spring-lake']) {
      expect(new Set(kindsOf(key)), key).toEqual(new Set(['improvement']));
    }
  });
});

describe('school budgets', () => {
  it('splits each district into costs the state counts and the rest, close to the state’s own figure', () => {
    const differences: number[] = [];
    for (const schools of towns.flatMap(schoolDistrictsOf)) {
      const groups = groupByStateCost(schools.spending);
      const sum = (lines: { amount: number }[]): number => lines.reduce((total, line) => total + line.amount, 0);

      // The two groups hold every category once.
      expect(groups.countedByState.length + groups.leftOutByState.length).toBe(schools.spending.length);
      expect(sum(groups.countedByState) + sum(groups.leftOutByState)).toBeCloseTo(schools.total, 0);

      if (!schools.enrolled || !schools.costPerPupil) {
        continue;
      }

      // The state's figure uses its own student count and accounts, so allow it to differ.
      const countedPerStudent = sum(groups.countedByState) / schools.enrolled;
      const difference = Math.abs(countedPerStudent - schools.costPerPupil.value) / schools.costPerPupil.value;
      expect(difference, schools.district).toBeLessThan(WIDEST_STATE_COST_TOLERANCE);
      differences.push(difference);
    }

    const usual = differences.filter((difference) => difference < USUAL_STATE_COST_TOLERANCE);
    expect(usual.length / differences.length).toBeGreaterThan(SHARE_WITHIN_USUAL_TOLERANCE);
  });

  it('match each district’s printed total, net of transfers between funds', () => {
    // Totals as printed on each district's 2025–26 budget summary.
    const printedTotals: Record<string, number> = {
      edison: 378_167_002,
      'highland-park': 49_399_462,
      metuchen: 61_222_057,
      piscataway: 162_126_846,
      'south-plainfield': 87_943_071,
      woodbridge: 378_539_753,
    };

    for (const [key, printedTotal] of Object.entries(printedTotals)) {
      const schools = townWithKey(key).schools!;
      const spending = schools.spending.reduce((total, line) => total + line.amount, 0);
      const revenues = Object.values(schools.revenues).reduce((total, amount) => total + amount, 0);

      expect(Math.abs(schools.total - printedTotal), key).toBeLessThan(DOLLAR_TOLERANCE);
      expect(Math.abs(spending - schools.total), key).toBeLessThan(DOLLAR_TOLERANCE);
      expect(Math.abs(revenues - schools.total), key).toBeLessThan(DOLLAR_TOLERANCE);
    }
  });

  it('are missing grades, students and the state’s cost only for districts that run no schools', () => {
    for (const { schools } of towns) {
      if (schools?.lastGrade === null) {
        expect(schools.enrolled, schools.district).toBeNull();
        expect(schools.costPerPupil, schools.district).toBeNull();
      }
    }

    expect(townWithKey('longport').schools?.grades).toBeNull();
  });

  it('counts the debt service levy with the operating levy', () => {
    expect(metuchen.schools!.revenues.propertyTax).toBe(45_573_917 + 4_173_380);
  });
});

describe('the main flow, of all local spending', () => {
  const graph = buildLocalFlow(metuchen);
  const population = metuchen.population.value;

  it('adds up the schools’, the town’s and the county’s money, per resident', () => {
    expect(bodyPerResident(graph, 'schools')).toBeCloseTo(metuchen.schools!.total / population);
    expect(bodyPerResident(graph, 'town')).toBeCloseTo(metuchen.budget!.total / population);
    expect(bodyPerResident(graph, 'county')).toBeCloseTo(metuchen.levy.county / population);
    expect(graph.totalPerResident).toBeCloseTo(
      (metuchen.schools!.total + metuchen.budget!.total + metuchen.levy.county) / population,
    );
  });

  it('splits property tax into homes and apartments, and businesses and land', () => {
    const shares = metuchen.taxBaseShares;
    const allShares = shares.homes + shares.apartments + shares.businesses + shares.vacantLand + shares.farms;
    const propertyTax =
      metuchen.schools!.revenues.propertyTax +
      metuchen.budget!.revenues.find((line) => line.category === 'propertyTax')!.amount +
      metuchen.levy.county;
    const residential = graph.links
      .filter((link) => link.sourceId === 'source:residential')
      .reduce((total, link) => total + link.perResident, 0);

    expect(propertyTaxPerResident(graph)).toBeCloseTo(propertyTax / population);
    expect(residential).toBeCloseTo((propertyTax * (shares.homes + shares.apartments)) / allShares / population);
  });

  it('shows only sources and the bodies with money', () => {
    expect(new Set(graph.nodes.map((node) => node.column))).toEqual(new Set(['source', 'body']));
    expect(graph.nodes.filter((node) => node.column === 'body').map((node) => node.name)).toEqual([
      'Schools',
      'Town',
      'County',
    ]);
  });

  it('counts fire and garbage districts, and leaves out improvement districts, which businesses pay for', () => {
    for (const town of towns) {
      const flow = buildLocalFlow(town);
      const counted = town.levy.districts.filter((district) => district.kind !== 'improvement');
      const levy = counted.reduce((total, district) => total + district.levy, 0);

      expect(bodyPerResident(flow, 'districts'), town.place).toBeCloseTo(levy / town.population.value);
      expect(
        flow.nodes.some((node) => node.name === 'Districts'),
        town.place,
      ).toBe(counted.length > 0);
    }

    expect(bodyPerResident(buildLocalFlow(townWithKey('woodbridge')), 'districts')).toBeGreaterThan(0);
    expect(bodyPerResident(graph, 'districts')).toBe(0);
  });

  it('shows a town without a budget by its property tax alone', () => {
    const woodbridge = townWithKey('woodbridge');
    const woodbridgeGraph = buildLocalFlow(woodbridge);

    expect(bodyPerResident(woodbridgeGraph, 'town')).toBeCloseTo(
      (woodbridge.levy.town + woodbridge.levy.library) / woodbridge.population.value,
    );
  });
});

describe('residential tax figures', () => {
  const figures = residentialTaxFigures(metuchen);

  it('counts homes and apartments as housing', () => {
    expect(residentialShareOfTaxBase(metuchen)).toBeCloseTo(0.852);
  });

  it('splits the tax on housing by each kind’s share of taxable value', () => {
    expect(figures.homesShareOfTax).toBeCloseTo(0.796 / 0.852);
    expect(figures.homesShareOfTax + figures.apartmentsShareOfTax).toBeCloseTo(1);
  });

  it('splits residents by the Census counts in homes and in apartment buildings', () => {
    expect(figures.homesShareOfResidents).toBeCloseTo(13_504 / (13_504 + 1_633));
  });

  it('gives each kind’s tax per resident: all levies times its share, over its residents', () => {
    expect(figures.homesTaxPerResident).toBeCloseTo((metuchen.levy.total * 0.796) / 13_504);
    expect(figures.apartmentsTaxPerResident).toBeCloseTo((metuchen.levy.total * 0.056) / 1_633);
  });
});

describe('the budget flow', () => {
  const budget = metuchen.budget!;
  const graph = buildBudgetFlow(budget, metuchen.taxBaseShares, metuchen.population.value);

  /** The money per resident flowing into, and out of, a node. */
  function flowsAt(nodeId: string): { into: number; outOf: number } {
    const sum = (links: typeof graph.links): number => links.reduce((total, link) => total + link.perResident, 0);

    return {
      into: sum(graph.links.filter((link) => link.targetId === nodeId)),
      outOf: sum(graph.links.filter((link) => link.sourceId === nodeId)),
    };
  }

  it('spends what the budget takes in, all of it per resident', () => {
    const atBudget = flowsAt(BUDGET_ID);

    expect(atBudget.into).toBeCloseTo(budget.total / metuchen.population.value);
    expect(atBudget.outOf).toBeCloseTo(atBudget.into);
    expect(graph.totalPerResident).toBeCloseTo(atBudget.into);
  });

  it('gives the share paid by housing as the town’s property tax times housing’s share of value', () => {
    const propertyTax = budget.revenues.find((line) => line.category === 'propertyTax')!.amount;
    const shares = metuchen.taxBaseShares;
    const allShares = shares.homes + shares.apartments + shares.businesses + shares.vacantLand + shares.farms;

    expect(residentialShareOf(graph, BUDGET_ID)).toBeCloseTo(
      (propertyTax * (shares.homes + shares.apartments)) / allShares / budget.total,
    );
  });

  it('refuses a town with no residents', () => {
    expect(() => buildBudgetFlow(budget, metuchen.taxBaseShares, 0)).toThrow(/population/);
  });
});
