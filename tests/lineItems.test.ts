/** Tests for the budgets' lines behind each category in the overview's bars, over every town on the site. */

import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { describeChanges, hasChanges } from '../scripts/data-changes.ts';
import { lineItemsOf, lineSourcesOf } from '../src/budget/lineItems.ts';
import { serviceCost, serviceDetails, type CostBasis, type ServiceScope } from '../src/budget/serviceCosts.ts';
import { linesAddingUpTo, parseBudgetLines } from '../src/data/budgetLines.ts';
import { TOWNS } from '../src/data/towns.ts';

const LINES_FOLDER = 'src/data/budget-lines';

const VIEWS: [ServiceScope, CostBasis][] = [
  ['all', 'resident'],
  ['all', 'household'],
  ['schools', 'resident'],
  ['schools', 'household'],
  ['schools', 'student'],
  ['town', 'resident'],
  ['town', 'household'],
  ['county', 'resident'],
];

/** The parts whose details no collected budget lists: property tax, which the site splits by payer, and other bodies. */
const PARTS_WITHOUT_LINES = ['homes', 'businesses', 'county', 'districts'];

/** The most that the lines may differ from the category, in dollars of the whole budget: rounding, in up to three budgets. */
const ROUNDING = 3;

/** A town's lines, from its file. */
function linesOf(townKey: string): ReturnType<typeof parseBudgetLines> {
  return parseBudgetLines(JSON.parse(readFileSync(`${LINES_FOLDER}/${townKey}.json`, 'utf8')));
}

describe('the files of budget lines', () => {
  it('are one for each town, and no others', () => {
    expect(readdirSync(LINES_FOLDER).sort()).toEqual(TOWNS.map((town) => `${town.key}.json`).sort());
  });
});

describe('lineItemsOf', () => {
  it('gives lines that add up to their category, in every view of every town', () => {
    const mismatches: string[] = [];
    let checked = 0;
    for (const town of TOWNS) {
      const lines = linesOf(town.key);
      for (const [scope, basis] of VIEWS) {
        const cost = serviceCost(town, scope, basis);
        for (const part of Object.keys({ ...cost?.byPayer, ...cost?.byUse })) {
          for (const detail of serviceDetails(town, scope, basis, part) ?? []) {
            const name = `${town.key}, ${scope} per ${basis}, ${part}, ${detail.key}`;
            const sources = lineSourcesOf(town, { scope, basis, part, detail: detail.key });
            const hasNoLines = scope === 'county' || PARTS_WITHOUT_LINES.includes(part);
            if (hasNoLines !== (sources.length === 0)) {
              mismatches.push(`${name}: ${sources.length} budgets`);
            }

            if (sources.length === 0) {
              continue;
            }

            const items = sources.flatMap((source) => lineItemsOf(town, lines, source, basis));
            const sum = items.reduce((total, item) => total + item.perUnit, 0);
            const smallestDivisor = basis === 'student' ? (town.schools?.enrolled ?? 1) : town.population.value;
            const tolerance = basis === 'household' ? ROUNDING / 100 + 0.01 : ROUNDING / smallestDivisor + 0.01;
            checked += 1;
            if (Math.abs(sum - detail.amount) > tolerance) {
              mismatches.push(`${name}: ${sum}, not ${detail.amount}`);
            }
          }
        }
      }
    }

    expect(mismatches).toEqual([]);
    expect(checked).toBeGreaterThan(10_000);
  });

  it('gives Metuchen’s police lines as its budget prints them', () => {
    const metuchen = TOWNS.find((town) => town.key === 'metuchen')!;
    const [source, ...others] = lineSourcesOf(metuchen, {
      scope: 'town',
      basis: 'resident',
      part: 'safety',
      detail: 'police',
    });

    expect(others).toEqual([]);
    expect(source.name).toBe('Metuchen’s 2025 budget');
    expect(lineItemsOf(metuchen, linesOf('metuchen'), source, 'resident')[0]).toEqual({
      label: 'POLICE - Salaries & Wages',
      amount: 4_654_300,
      perUnit: 4_654_300 / metuchen.population.value,
    });
  });
});

describe('linesAddingUpTo', () => {
  const lines = [
    { label: 'Small', amount: 10 },
    { label: 'Nothing', amount: 0 },
    { label: 'Large', amount: 90 },
  ];

  it('sorts the lines, and leaves out those that are zero', () => {
    expect(linesAddingUpTo(100, lines).map((line) => line.label)).toEqual(['Large', 'Small']);
  });

  it('says how much of a total is on no line', () => {
    expect(linesAddingUpTo(150, lines).at(-1)).toEqual({
      label: 'In the budget’s total, but not on a line of its own',
      amount: 50,
    });
  });

  it('says how much the lines have beyond the total', () => {
    expect(linesAddingUpTo(80, lines).at(-1)).toEqual({
      label: 'On the budget’s lines, but not in its total',
      amount: -20,
    });
  });
});

describe('describeChanges', () => {
  it('names a town whose budget only has a line renamed', () => {
    const town = TOWNS[0];
    const data = { towns: [town], municipalities: [], sources: [] };
    const buildWith = (label: string): Parameters<typeof hasChanges>[0] => ({
      data,
      budgetLines: {
        [town.key]: {
          town: { revenues: {}, spending: { police: [{ label, amount: 1 }] } },
          schools: null,
          regionalSchools: null,
        },
      },
      leftOut: [],
      unknown: [],
    });

    expect(hasChanges(buildWith('Polcie'), buildWith('Police'))).toBe(true);
    expect(describeChanges(buildWith('Polcie'), buildWith('Police'))).toContain('changes to their budgets’ lines (1)');
    expect(hasChanges(buildWith('Police'), buildWith('Police'))).toBe(false);
  });
});
