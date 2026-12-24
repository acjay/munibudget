/**
 * Figures worked out from a town's facts (see `src/data/townFacts.ts`) for the page: what share of
 * the tax the average home pays, how much of the town's budget residential property tax pays, and
 * which sources a group of figures came from.
 *
 * Each function names the years it combines, because a town's facts can come from different years.
 */

import type { SourcedFigure, TownFacts } from '../data/townFacts.ts';

/**
 * The fraction of a town-wide property tax levy that the average home pays: its assessed value over
 * the town's net taxable value. Both are from the typical-home year and the net taxable value's
 * year, which the caller should check match. Throws if the town has no taxable value.
 */
export function averageHomeShareOfLevy(facts: TownFacts): number {
  if (facts.netTaxableValue.value <= 0) {
    throw new Error(`${facts.townName} has no net taxable value to share a levy over.`);
  }

  return facts.typicalHome.averageAssessment.value / facts.netTaxableValue.value;
}

/** The fraction of taxable value that is housing: homes and apartment buildings. */
export function residentialShareOfTaxBase(facts: TownFacts): number {
  return facts.taxBaseShares.homes + facts.taxBaseShares.apartments;
}

/**
 * The fraction of the town's own budget paid by property tax on housing: the part raised by taxes,
 * times housing's share of taxable value, over the whole budget. It combines the budget's year with
 * the tax base shares' year.
 */
export function residentialShareOfTownBudget(facts: TownFacts): number {
  const budget = facts.municipalBudget;

  return (budget.raisedByTaxes * residentialShareOfTaxBase(facts)) / budget.total;
}

/** A source written as a pointer to the one before it, such as "same Taxation file". */
const SAME_AS_ABOVE_SOURCE = /^same\b/i;

/**
 * The distinct sources of a group of figures, in order, without the ones that only point back to a
 * source before them.
 */
export function distinctSources(figures: SourcedFigure[]): string[] {
  const sources = figures.map((figure) => figure.source).filter((source) => !SAME_AS_ABOVE_SOURCE.test(source));

  return [...new Set(sources)];
}
