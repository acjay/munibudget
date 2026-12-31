/**
 * The lines of the budgets behind one category in the overview's stacked bars (see `WhoPays`), such as every line that
 * the site counts as police. A category's money can come from more than one budget: the town's, its school district's,
 * and a regional school district's.
 *
 * - `lineSourcesOf` says which budgets list a category, from the town's facts alone, so that the page knows whether a
 *   category can be opened before it has downloaded the lines.
 * - `lineItemsOf` gives the lines, each with its amount in the budget and in the bars' measure.
 */

import type { TownBudgetLines } from '../data/budgetLines.ts';
import type { SourceId } from '../data/sources.ts';
import type { SchoolBudget, TownFacts } from '../data/townFacts.ts';
import { householdCount, isPayer, type CostBasis, type ServiceScope } from './serviceCosts.ts';
import { townShareOf } from './townFigures.ts';

/** One of a town's budgets, as `TownBudgetLines` names it. */
type BudgetName = keyof TownBudgetLines;

/** A budget that lists a category, and where in it the category's lines are. */
export type LineSource = {
  budget: BudgetName;
  side: 'revenues' | 'spending';
  category: string;

  /** The budget's name with its year, e.g. "Metuchen’s 2025 budget". */
  name: string;
  sources: SourceId[];

  /** The part of the budget that the town pays: all of it, unless it is a school district that several towns share. */
  townShare: number;
};

/** A line, with its amount in the budget and what that comes to for each resident, household, or student, in dollars. */
export type LineItem = { label: string; amount: number; perUnit: number };

/** A category of the bars: the service shown, what the cost is divided by, the bar's part, and the detail in the part. */
export type CategoryShown = { scope: ServiceScope; basis: CostBasis; part: string; detail: string };

/** The amount of a source of a district's revenue, by the bars' key for it; zero for one that districts do not have. */
function schoolRevenue({ revenues }: SchoolBudget, category: string): number {
  switch (category) {
    case 'stateAid':
      return revenues.stateAid;
    case 'surplus':
      return revenues.reserves;
    case 'otherRevenue':
      return revenues.other;
    default:
      return 0;
  }
}

/** The bodies whose budgets a category is in, and its key there. Empty for property tax, which the page splits by payer. */
function placeOf({ scope, part, detail }: CategoryShown): {
  bodies: ('schools' | 'town')[];
  side: LineSource['side'];
  category: string;
} {
  const ownBodies: ('schools' | 'town')[] = scope === 'all' ? ['town', 'schools'] : scope === 'county' ? [] : [scope];

  if (part === 'homes' || part === 'businesses') {
    return { bodies: [], side: 'revenues', category: detail };
  }

  // Among all the services, state aid is split by the body that gets it.
  if (part === 'stateAid' && scope === 'all') {
    return { bodies: detail === 'schools' || detail === 'town' ? [detail] : [], side: 'revenues', category: part };
  }

  if (isPayer(part)) {
    return { bodies: ownBodies, side: 'revenues', category: detail };
  }

  if (scope === 'all') {
    return { bodies: part === 'schools' || part === 'town' ? [part] : [], side: 'spending', category: detail };
  }

  return { bodies: ownBodies, side: 'spending', category: detail };
}

/**
 * The budgets that list a category's lines, without those that have no money in it. Empty for a category that is not in
 * any collected budget, such as a county tax or the property tax on homes.
 */
export function lineSourcesOf(facts: TownFacts, shown: CategoryShown): LineSource[] {
  const { bodies, side, category } = placeOf(shown);
  const found: LineSource[] = [];

  const budget = facts.budget;
  if (budget && bodies.includes('town')) {
    const totals: { category: string; amount: number }[] =
      side === 'revenues' ? budget.revenues : budget.appropriations;
    if (totals.some((total) => total.category === category && total.amount !== 0)) {
      found.push({
        budget: 'town',
        side,
        category,
        name: `${facts.place}’s ${budget.year} ${budget.introducedNote ? 'introduced budget' : 'budget'}`,
        sources: budget.sources,
        townShare: 1,
      });
    }
  }

  if (bodies.includes('schools')) {
    // Costs for each student count only the town's own district (see `serviceCosts.ts`).
    const names = shown.basis === 'student' ? (['schools'] as const) : (['schools', 'regionalSchools'] as const);
    for (const name of names) {
      const district = facts[name];
      const amount =
        district &&
        (side === 'revenues'
          ? schoolRevenue(district, category)
          : district.spending.find((total) => total.category === category)?.amount);
      if (district && amount) {
        found.push({
          budget: name,
          side,
          category,
          name: `${district.district}, ${district.schoolYear} budget`,
          sources: district.sources,
          townShare: townShareOf(district),
        });
      }
    }
  }

  return found;
}

/** The number of residents, households, or students that a cost is divided by; zero if the town has none. */
function divisorOf(facts: TownFacts, basis: CostBasis): number {
  switch (basis) {
    case 'resident':
      return facts.population.value;
    case 'household':
      return householdCount(facts);
    case 'student':
      return facts.schools?.enrolled ?? 0;
  }
}

/** The lines of a category in one budget, in the order of `TownBudgetLines`. */
export function lineItemsOf(
  facts: TownFacts,
  lines: TownBudgetLines,
  { budget, side, category, townShare }: LineSource,
  basis: CostBasis,
): LineItem[] {
  const byCategory: Partial<Record<string, { label: string; amount: number }[]>> = lines[budget]?.[side] ?? {};

  // Costs for each student count the whole of the district, whoever pays for it.
  const factor = (basis === 'student' ? 1 : townShare) / divisorOf(facts, basis);

  return (byCategory[category] ?? []).map((line) => ({ ...line, perUnit: line.amount * factor }));
}
