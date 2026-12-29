import { describe, expect, it } from 'vitest';

import townsJson from '../src/data/towns.json';
import { parseTowns } from '../src/data/townFacts.ts';
import {
  breakdownOf,
  breakdownValue,
  formatExact,
  UNBROKEN_METRICS,
  type BreakdownPart,
} from '../src/metrics/breakdowns.ts';
import { allMetricIds, metricFor, type NumberMetricId } from '../src/metrics/metrics.ts';

const towns = parseTowns(townsJson);
const metuchen = towns.find((town) => town.key === 'metuchen')!;

const NUMBER_METRIC_IDS = allMetricIds().filter((id): id is NumberMetricId => metricFor(id).kind === 'number');

/** How far a breakdown may be from its figure, as a fraction: sources round some of the figures they print. */
const ROUNDING_TOLERANCE = 0.0001;

/** The parts of a metric's breakdown for Metuchen, by name. */
function metuchenParts(id: NumberMetricId): BreakdownPart[] {
  return breakdownOf(id, metuchen)?.parts ?? [];
}

describe('breakdowns', () => {
  it('come to the figure they explain, for every metric and town', () => {
    const mismatches: string[] = [];
    for (const town of towns) {
      for (const id of NUMBER_METRIC_IDS) {
        const reading = metricFor(id).read(town);
        const breakdown = breakdownOf(id, town);
        if (!reading || !breakdown) {
          continue;
        }

        const value = breakdownValue(breakdown);
        if (!(Math.abs(value - reading.value) <= Math.abs(reading.value) * ROUNDING_TOLERANCE + 1e-9)) {
          mismatches.push(`${town.place}, ${id}: ${value} is not ${reading.value}`);
        }
      }
    }

    expect(mismatches).toEqual([]);
  });

  it('exist for every figure that is not zero, unless the metric is listed as having none', () => {
    const missing = towns.flatMap((town) =>
      NUMBER_METRIC_IDS.filter((id) => {
        const reading = metricFor(id).read(town);

        return reading && reading.value !== 0 && !(id in UNBROKEN_METRICS) && !breakdownOf(id, town);
      }).map((id) => `${town.place}, ${id}`),
    );

    expect(missing).toEqual([]);
  });

  it('lead to a figure that a source gives, and never in a circle', () => {
    /** Follows every part that can be opened, and throws if one leads back to a metric it came from. */
    function follow(id: NumberMetricId, trail: NumberMetricId[]): void {
      expect(trail, `${id} is worked out from itself`).not.toContain(id);
      for (const part of metuchenParts(id)) {
        expect(part.sources.length, part.name).toBeGreaterThan(0);
        if (part.metric) {
          expect(metricFor(part.metric).read(metuchen)?.value).toBe(part.value);
          follow(part.metric, [...trail, id]);
        }
      }
    }

    for (const id of NUMBER_METRIC_IDS) {
      follow(id, []);
    }
  });

  it('add the combined total up from the budgets and taxes that can each be opened', () => {
    expect(metuchenParts('combinedBudgetTotal').map((part) => part.metric)).toEqual([
      'schoolBudgetTotal',
      'townBudgetTotal',
      'countyLevyTotal',
      'specialDistrictsTotal',
    ]);
  });

  it('count property tax, and say so, for a budget that is not collected', () => {
    const withoutBudget = towns.find((town) => town.budget === null)!;
    const part = breakdownOf('combinedBudgetTotal', withoutBudget)?.parts[1];

    expect(part?.metric).toBeUndefined();
    expect(part?.value).toBe(withoutBudget.levy.town + withoutBudget.levy.library);
    expect(part?.note).toContain('not collected');
  });

  it('take off state aid that pays part of the county’s tax', () => {
    const withAid = towns.find((town) => town.levy.countyStateAid > 0)!;
    const breakdown = breakdownOf('countyLevyTotal', withAid);

    expect(breakdown?.parts.at(-1)?.value).toBe(-withAid.levy.countyStateAid);
  });

  it('show figures exactly enough to check', () => {
    expect(metuchenParts('populationDensity').map((part) => formatExact(part.format, part.value))).toEqual([
      '15,144',
      '2.837 square miles',
    ]);
    expect(formatExact('moneyCompact', 61_222_057)).toBe('$61,222,057');
  });

  it('mark the totals that a budget prints', () => {
    expect(breakdownOf('townBudgetTotal', metuchen)).toMatchObject({ kind: 'sum', isPrinted: true });
    expect(breakdownOf('combinedBudgetTotal', metuchen)).toMatchObject({ kind: 'sum', isPrinted: false });
  });
});
