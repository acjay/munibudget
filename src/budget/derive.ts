/**
 * Figures worked out from a town's data, for the charts: how the average home's tax bill splits
 * among the bodies that levy it, what share of the property tax each class of property pays, and
 * what a cost to the town comes to on the average home's bill.
 *
 * ## How the property tax is shared
 *
 * In New Jersey, every class of property in a town is taxed at the same rate. So each property
 * pays the same fraction of every levy: its assessed value divided by the town's total assessed
 * value. That one fraction gives both the average home's bill and each class's share of the tax.
 * Revaluations drift out of date between years, which the real data will need to correct with the
 * state's equalization ratios; the mock data does not.
 */

import type { BudgetLine, LevyComponent, PropertyClass, SpendingFunction, TownYear } from '../data/types.ts';

/** Grant revenues, and the spending they pay for: in a New Jersey budget, the two always match. */
const GRANT_REVENUE = 'grants';
const GRANT_SPENDING: SpendingFunction = 'grantFundedPrograms';

/** The sum of a list of budget lines' amounts. */
export function totalOf<Category extends string>(lines: BudgetLine<Category>[]): number {
  return lines.reduce((total, line) => total + line.amount, 0);
}

/**
 * The fraction of every levy that the average home pays: its assessed value over the town's total
 * taxable value. Throws if the town has no taxable value, as no share can be worked out.
 */
export function averageHomeShare(town: TownYear): number {
  const totalAssessedValue = totalOf(town.assessedValueByClass);
  if (totalAssessedValue <= 0) {
    throw new Error(`${town.townName} ${town.year} has no taxable value to share its levies over.`);
  }

  return town.averageHomeAssessedValue / totalAssessedValue;
}

/** The average home's tax bill, split by the body that levies each part. */
export function averageBillByLevy(town: TownYear): BudgetLine<LevyComponent>[] {
  const share = averageHomeShare(town);

  return town.levies.map((levy) => ({ category: levy.category, amount: levy.amount * share }));
}

/** The classes of property that are housing: homes and apartment buildings. */
const RESIDENTIAL_CLASSES = new Set<PropertyClass>(['homes', 'apartments']);

/**
 * The fraction of the town's taxable value that is housing (homes and apartment buildings), which is
 * also the fraction of every levy that residential property pays.
 */
export function residentialValueShare(town: TownYear): number {
  const residentialValue = totalOf(
    town.assessedValueByClass.filter((propertyClass) => RESIDENTIAL_CLASSES.has(propertyClass.category)),
  );

  return residentialValue / totalOf(town.assessedValueByClass);
}

/**
 * What a yearly cost to the town comes to on the average home's tax bill, if property tax paid all
 * of it. Takes the cost in dollars a year; returns dollars a year.
 */
export function costToAverageHome(town: TownYear, yearlyCost: number): number {
  return yearlyCost * averageHomeShare(town);
}

/**
 * The municipal budget, with or without grant-funded spending and the grants that pay for it.
 * Without them, what is left is what the town's own revenues pay for.
 */
export function municipalBudget(
  town: TownYear,
  shouldIncludeGrants: boolean,
): Pick<TownYear, 'municipalRevenues' | 'municipalSpending'> {
  if (shouldIncludeGrants) {
    return { municipalRevenues: town.municipalRevenues, municipalSpending: town.municipalSpending };
  }

  return {
    municipalRevenues: town.municipalRevenues.filter((line) => line.category !== GRANT_REVENUE),
    municipalSpending: town.municipalSpending.filter((line) => line.category !== GRANT_SPENDING),
  };
}
