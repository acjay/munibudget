/**
 * The orders that the town chooser can list towns in: by name, or by one of the site's key figures.
 *
 * - `TOWN_SORTS` lists the figures, with the short label that the chooser's menu gives each.
 * - `rankTowns` puts towns in order by a figure, and gives each one's value as the chooser shows it.
 *
 * The figures are the page's own metrics (see `metrics.ts`), so a value in the chooser always matches the
 * value on the town's page.
 */

import { isMissingBudget } from '../budget/townFigures.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { absenceOf, formatReading, metricFor, type NumberMetricId } from './metrics.ts';

/** A figure that towns can be sorted by. */
type TownSortOption = {
  metric: NumberMetricId;
  label: string;

  /** Whether a town whose budget is not collected has only a minimum for this figure. */
  countsBudgets?: boolean;
};

export const TOWN_SORTS = [
  { metric: 'population', label: 'Population' },
  { metric: 'populationDensity', label: 'Residents per square mile' },
  { metric: 'medianHouseholdIncome', label: 'Median household income' },
  { metric: 'incomePerCapita', label: 'Income per person' },
  { metric: 'medianAge', label: 'Median age' },
  { metric: 'combinedBudgetTotal', label: 'Total local budget', countsBudgets: true },
  { metric: 'spendingPerResident', label: 'Spending per resident', countsBudgets: true },
  { metric: 'averageHomeBill', label: 'Average home’s tax bill' },
  { metric: 'effectiveTaxRate', label: 'Property tax rate' },
  { metric: 'averageSalePrice', label: 'Average home sale price' },
  { metric: 'taxBasePerResident', label: 'Tax base per resident' },
] as const satisfies TownSortOption[];

/** The name of a figure that towns can be sorted by. */
export type TownSortMetric = (typeof TOWN_SORTS)[number]['metric'];

/** Which end of the figure comes first. */
export type SortDirection = 'largestFirst' | 'smallestFirst';

/** The order the chooser lists towns in. */
export type TownSort = { kind: 'name' } | { kind: 'figure'; metric: TownSortMetric; direction: SortDirection };

/** The figure with this name, or null if there is none, as when a menu's value means "by name". */
export function townSortMetric(name: string): TownSortMetric | null {
  return TOWN_SORTS.find((option) => option.metric === name)?.metric ?? null;
}

/** A town in a ranked list, with its value in words, e.g. "at least $10.9M", or null and why it has none. */
export type RankedTown = { town: TownFacts; value: string } | { town: TownFacts; value: null; absence: string };

/**
 * Towns in order by a figure. Towns whose figure is not collected come last whichever the direction, and
 * towns with the same value stay in the order given.
 */
export function rankTowns(towns: TownFacts[], metricId: TownSortMetric, direction: SortDirection): RankedTown[] {
  const metric = metricFor(metricId);
  const option: TownSortOption | undefined = TOWN_SORTS.find((candidate) => candidate.metric === metricId);
  const sign = direction === 'largestFirst' ? -1 : 1;

  return towns
    .map((town) => ({ town, reading: metric.read(town) }))
    .sort((first, second) => {
      if (!first.reading || !second.reading) {
        return Number(!first.reading) - Number(!second.reading);
      }

      return sign * (first.reading.value - second.reading.value);
    })
    .map(({ town, reading }) => {
      if (!reading) {
        return { town, value: null, absence: absenceOf(metric.id, town) };
      }

      const isMinimum = option?.countsBudgets === true && isMissingBudget(town);

      return { town, value: `${isMinimum ? 'at least ' : ''}${formatReading(metric, reading)}` };
    });
}
