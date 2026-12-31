/**
 * The lines of a town's budgets: every amount that the town's own budget and its school districts' budgets list, by the
 * site's category for it. `TownFacts` has only the total of each category, which is what most of the page needs.
 *
 * All the towns' lines together are several times the size of the rest of the site's data, so each town has a file
 * of its own, `src/data/budget-lines/<town's key>.json`. `scripts/build-data.ts` writes the files, and `useBudgetLines`
 * downloads one when a reader first opens a category in that town. `parseBudgetLines` checks its contents.
 */

import { z } from 'zod';

import {
  appropriationCategorySchema,
  revenueCategorySchema,
  schoolSpendingCategorySchema,
  type AppropriationCategory,
  type RevenueCategory,
  type SchoolSpendingCategory,
} from './townFacts.ts';

/** How far apart two dollar figures may be and still agree, allowing for rounding in the sources. */
export const DOLLAR_TOLERANCE = 1;

/** One line: its label as the budget prints it, and its amount in dollars, which is negative for a deduction. */
export type BudgetLine = { label: string; amount: number };

/** A district's revenues other than property tax, named as the sources in the page's charts are (see `FlowSource`). */
export type SchoolRevenueCategory = 'stateAid' | 'surplus' | 'otherRevenue';

/** The lines of both sides of one budget, by category, largest first. A category without any money is left out. */
export type LinesOfBudget<Revenue extends string, Spending extends string> = {
  revenues: Partial<Record<Revenue, BudgetLine[]>>;
  spending: Partial<Record<Spending, BudgetLine[]>>;
};

export type MunicipalBudgetLines = LinesOfBudget<RevenueCategory, AppropriationCategory>;
export type SchoolBudgetLines = LinesOfBudget<SchoolRevenueCategory, SchoolSpendingCategory>;

/** The lines of each of a town's budgets. Each is null where the same budget in `TownFacts` is. */
export type TownBudgetLines = {
  town: MunicipalBudgetLines | null;
  schools: SchoolBudgetLines | null;
  regionalSchools: SchoolBudgetLines | null;
};

const linesSchema = z.array(z.object({ label: z.string(), amount: z.number() }));

const schoolLinesSchema = z.object({
  revenues: z.partialRecord(z.enum(['stateAid', 'surplus', 'otherRevenue']), linesSchema),
  spending: z.partialRecord(schoolSpendingCategorySchema, linesSchema),
});

const townBudgetLinesSchema = z.object({
  town: z
    .object({
      revenues: z.partialRecord(revenueCategorySchema, linesSchema),
      spending: z.partialRecord(appropriationCategorySchema, linesSchema),
    })
    .nullable(),
  schools: schoolLinesSchema.nullable(),
  regionalSchools: schoolLinesSchema.nullable(),
}) satisfies z.ZodType<TownBudgetLines>;

/** What to call the part of a total that no line of the budget gives. */
const UNLISTED_LABEL = 'In the budget’s total, but not on a line of its own';

/** What to call the amount by which a budget's lines are more than its total. */
const UNCOUNTED_LABEL = 'On the budget’s lines, but not in its total';

/**
 * A category's lines, largest first, without those that are zero. If they do not add up to the category's total, a last line
 * says by how much they differ, because some budgets print a total that their lines do not explain.
 */
export function linesAddingUpTo(total: number, lines: BudgetLine[]): BudgetLine[] {
  const listed = lines.filter((line) => line.amount !== 0).sort((first, second) => second.amount - first.amount);
  const difference = total - listed.reduce((sum, line) => sum + line.amount, 0);

  return Math.abs(difference) <= DOLLAR_TOLERANCE
    ? listed
    : [...listed, { label: difference > 0 ? UNLISTED_LABEL : UNCOUNTED_LABEL, amount: difference }];
}

/** Checks a town's file of lines. Takes its parsed JSON. Throws a Zod error naming each field that is wrong. */
export function parseBudgetLines(json: unknown): TownBudgetLines {
  return townBudgetLinesSchema.parse(json);
}
