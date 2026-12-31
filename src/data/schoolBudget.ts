/**
 * The reader for a school district's budget in a collected file: the district's User Friendly Budget
 * Summary from the state Department of Education, line by line, plus its enrollment and the state's
 * cost per pupil.
 *
 * `schoolDistrictSchema` names the fields the site uses. `schoolBudgetFrom` turns them into the site's
 * `SchoolBudget`, grouping the spending lines by their account codes, and gives every line of each group.
 *
 * ## How the budget is counted
 *
 * A district's budget has three funds: the operating budget (the general fund, accounts starting 10,
 * 11, 12 and 13), grants (the special revenue fund, 20) and debt payments (the debt service fund, 40).
 * Some money moves between them, such as reserves sent to pay debt. The budget prints those transfers
 * as "Deduct" lines and prints a total net of them, which the site uses, so each dollar is counted
 * once. The grouped spending must add up to that printed total, or `schoolBudgetFrom` throws.
 *
 * An account that the site does not know is counted as `other`, and reported, so that a new kind of cost does
 * not keep a town off the site.
 */

import { z } from 'zod';

import {
  DOLLAR_TOLERANCE,
  linesAddingUpTo,
  type BudgetLine,
  type SchoolBudgetLines,
  type SchoolRevenueCategory,
} from './budgetLines.ts';
import type { SourceId } from './sources.ts';
import type { ReportUnknown } from './unknownItems.ts';
import {
  LAST_GRADE_OF_HIGH_SCHOOL,
  type BudgetCategoryTotal,
  type SchoolBudget,
  type SchoolSpendingCategory,
} from './townFacts.ts';

/** How many of a category's lines the site keeps, to name in its tooltip. */
const LARGEST_LINES_KEPT = 3;

/**
 * The spending category of each account code, by the start of the code, checked in order so the first
 * match wins. The codes are the state's chart of accounts for school districts; an "X" stands for any
 * digit, as the budget summary prints them.
 */
const SPENDING_CATEGORY_BY_ACCOUNT_PREFIX: [string, SchoolSpendingCategory][] = [
  // Equipment, construction and money set aside for them.
  ['12-', 'capital'],
  ['10-60', 'capital'],
  ['11-XXX-XXX-2XX', 'benefits'],
  // Tuition paid to other schools for students placed there, mostly for special education. The state
  // leaves it out of its cost per pupil, so the site keeps it apart.
  ['11-000-100', 'tuition'],
  // Special education classes, therapy, aides and the child study teams.
  ['11-2XX-100', 'specialEducation'],
  ['11-000-216', 'specialEducation'],
  ['11-000-217', 'specialEducation'],
  ['11-000-219', 'specialEducation'],
  // Classes, including basic skills, bilingual education, summer school, activities and athletics.
  ['11-1', 'instruction'],
  ['11-230-100', 'instruction'],
  ['11-240-100', 'instruction'],
  ['11-3', 'instruction'],
  ['11-4', 'instruction'],
  ['13-', 'instruction'],
  // Attendance, health, guidance, curriculum, school libraries and teacher training.
  ['11-000-211', 'studentSupport'],
  ['11-000-213', 'studentSupport'],
  ['11-000-218', 'studentSupport'],
  ['11-000-221', 'studentSupport'],
  ['11-000-222', 'studentSupport'],
  ['11-000-223', 'studentSupport'],
  // The district office, school principals, business office and its computers.
  ['11-000-230', 'administration'],
  ['11-000-240', 'administration'],
  ['11-000-251', 'administration'],
  ['11-000-252', 'administration'],
  ['11-000-26', 'buildings'],
  ['11-000-270', 'transportation'],
  // Money for the schools' own budgets, in the districts that give each school one, and for charter schools and
  // Camden's Renaissance schools.
  ['10-000-520-930', 'schoolBudgets'],
  ['10-000-100-5', 'charterSchools'],
  // Food services, community programs, and other transfers out of the operating budget.
  ['10-610', 'other'],
  ['20-218-520-930', 'other'],
  ['11-000-310', 'other'],
  ['11-800-330', 'other'],
  ['10-000', 'other'],
];

/** The labels of the lines that hold the funds' totals, as the budget summary prints them. */
const NET_TOTAL_LABEL = 'Total Expenditures Net of Transfers';
const GRANTS_TOTAL_LABEL = 'Total Special Revenue Funds';
const DEBT_TOTAL_LABEL = 'Total Debt Service Funds';

/** The words a line's label starts with when the line is a total, or a transfer to take out. */
const TOTAL_PREFIX = 'Total';
const GRAND_TOTAL_WORDS = 'Grand Total';
const DEDUCT_PREFIX = 'Deduct';

/** How the accounts of the grants fund and the debt service fund start. */
const GRANTS_ACCOUNT_PREFIX = '20-';
const DEBT_ACCOUNT_PREFIX = '40-';

/** The data repository's groups for revenue lines that are property tax, state aid, and money from past years. */
const PROPERTY_TAX_GROUPS = ['local_tax_levy', 'debt_service_fund_local_tax_levy'];
const STATE_AID_GROUP = 'state_aid';
const RESERVES_GROUP = 'fund_balance_and_other_sources';

/** Two lines of the debt service fund's revenue. When a budget has both, the first is the second's subtotal. */
const MISCELLANEOUS_LABEL = 'Miscellaneous';
const OTHER_MISCELLANEOUS_LABEL = 'Other Miscellaneous';

/** The words that start many of the summary's line labels, which the site leaves off. */
const UNDISTRIBUTED_PREFIX = 'Undistributed Expenditures';

const schoolLineSchema = z.object({
  description: z.string(),
  account: z.string().nullable(),
  amount_2025_26: z.number().nullable(),
});

const schoolRevenueLineSchema = z.object({
  description: z.string(),
  amount_2025_26: z.number().nullable(),

  // The data repository's group for the line, or null for a total.
  site_group: z.string().nullable(),
});

/** The grades a district teaches, written as "PK-12", with the last of them as a number. */
const gradesSchema = z
  .string()
  .transform((grades) => ({ label: grades.replace('-', '–'), last: Number(grades.split('-').at(-1)) }))
  .pipe(z.object({ label: z.string(), last: z.number().int().min(1).max(LAST_GRADE_OF_HIGH_SCHOOL) }));

const perPupilSchema = z.record(z.string(), z.object({ value: z.number() }));

export const schoolDistrictSchema = z.object({
  year: z.string(),
  source: z.string(),
  district: z.string(),

  // Null for a district that runs no schools. The file then has a note that says so, and no cost per pupil.
  grades: gradesSchema.nullable(),
  no_schools_note: z.string().optional(),

  // Only for a district that several towns share: this town's fraction of the district's levy, which is zero if
  // the town paid nothing that year.
  town_share: z.object({ value: z.number().min(0).max(1), source: z.string() }).optional(),
  revenues_general_fund: z.object({
    local_levy_total: z.number(),
    state_aid: z.number(),
    fund_balance_and_other_sources: z.number(),
  }),
  revenue_lines: z.array(schoolRevenueLineSchema),
  spending_lines: z.array(schoolLineSchema),
  enrollment: z.record(z.string(), z.object({ '2025-26_estimate': z.number().nullable().optional() })),
  cost_per_pupil_tges: z
    .object({ budgetary_cost_per_pupil: z.object({ file: z.string(), per_pupil: perPupilSchema }) })
    .optional(),
});

type SchoolDistrict = z.infer<typeof schoolDistrictSchema>;
type SchoolLine = z.infer<typeof schoolLineSchema>;

/** Gives the source of a file path, and throws if it is not in the data repository's list. */
type SourceOfPath = (path: string) => SourceId;

/** The category of an account code, or null if the site does not know the code. */
function categoryOfAccount(account: string): SchoolSpendingCategory | null {
  const match = SPENDING_CATEGORY_BY_ACCOUNT_PREFIX.find(([prefix]) => account.startsWith(prefix));

  return match ? match[1] : null;
}

/** A line's label without the summary's long prefixes, e.g. "Student Transportation Services". */
function shortLabel(description: string): string {
  if (!description.startsWith(UNDISTRIBUTED_PREFIX)) {
    return description;
  }

  return description.slice(UNDISTRIBUTED_PREFIX.length).replace(/^[-–\s]+/, '');
}

/** The amount on the line with exactly this label, or null if there is none. */
function amountLabeled(lines: SchoolLine[], label: string): number | null {
  const line = lines.find((candidate) => candidate.description.trim().toLowerCase() === label.toLowerCase());

  return line ? (line.amount_2025_26 ?? 0) : null;
}

/** Whether a line belongs to the operating budget and is an item, not a total. */
function isOperatingItem(line: SchoolLine): boolean {
  const account = line.account;
  if (account === null) {
    return false;
  }

  const description = line.description.trim();

  return (
    !description.startsWith(TOTAL_PREFIX) &&
    !description.includes(GRAND_TOTAL_WORDS) &&
    !description.startsWith(DEDUCT_PREFIX) &&
    !account.startsWith(GRANTS_ACCOUNT_PREFIX) &&
    !account.startsWith(DEBT_ACCOUNT_PREFIX)
  );
}

/** The lines of the grants fund. Some of its money can be only in the fund's total. */
function grantLines(lines: SchoolLine[]): BudgetLine[] {
  return lines
    .filter(
      ({ account, description }) =>
        account?.startsWith(GRANTS_ACCOUNT_PREFIX) &&
        !description.trim().startsWith(TOTAL_PREFIX) &&
        !description.trim().startsWith(DEDUCT_PREFIX),
    )
    .map((line) => ({ label: shortLabel(line.description), amount: line.amount_2025_26 ?? 0 }));
}

/** The lines of the debt service fund, whose payments the budget prints only as a total, "Total Regular Debt Service". */
function debtLines(lines: SchoolLine[]): BudgetLine[] {
  return lines
    .filter(
      (line) => line.account?.startsWith(DEBT_ACCOUNT_PREFIX) && !line.description.trim().startsWith(DEDUCT_PREFIX),
    )
    .map((line) => ({ label: line.description.trim(), amount: line.amount_2025_26 ?? 0 }));
}

/**
 * The district's revenue lines other than property tax, by the site's category, with transfers between funds taken out.
 *
 * Property tax is left out because the page shows it by who pays it. The exception is a tax line that the district's
 * levy total does not count, such as "Local Tax Levy-Premerger Debt" in Haddonfield. `SchoolBudget` then has it in the
 * other revenue, so it is listed there.
 */
function revenueLinesOf(district: SchoolDistrict): Record<SchoolRevenueCategory, BudgetLine[]> {
  const lines = district.revenue_lines.map((line) => ({
    label: line.description.trim(),
    group: line.site_group,
    amount: line.amount_2025_26 ?? 0,
  }));
  const taxLines = lines.filter(({ group }) => group !== null && PROPERTY_TAX_GROUPS.includes(group));
  const uncountedTax =
    taxLines.reduce((sum, line) => sum + line.amount, 0) - district.revenues_general_fund.local_levy_total;
  const hasSubtotal = lines.some(({ label }) => label === MISCELLANEOUS_LABEL);
  const byCategory: Record<SchoolRevenueCategory, BudgetLine[]> = { stateAid: [], surplus: [], otherRevenue: [] };

  for (const { label, group, amount } of lines) {
    const isTotal = group === null || (hasSubtotal && label === OTHER_MISCELLANEOUS_LABEL);
    const isCountedTax =
      group !== null && PROPERTY_TAX_GROUPS.includes(group) && Math.abs(uncountedTax - amount) > DOLLAR_TOLERANCE;
    if (isTotal || isCountedTax) {
      continue;
    }

    const category = group === STATE_AID_GROUP ? 'stateAid' : group === RESERVES_GROUP ? 'surplus' : 'otherRevenue';
    byCategory[category].push({ label, amount: label.startsWith(DEDUCT_PREFIX) ? -amount : amount });
  }

  return byCategory;
}

/** A district's spending by category, and every line of each category. */
type SpendingRead = { totals: BudgetCategoryTotal<SchoolSpendingCategory>[]; lines: SchoolBudgetLines['spending'] };

/**
 * The district's spending by category, largest first: the operating budget's items grouped by account,
 * with the grant and debt funds as one category each, and transfers between funds taken out. It counts an
 * account that the site does not know as `other`, and reports it. Throws if the categories do not add up to the
 * printed total.
 */
function spendingOf(district: SchoolDistrict, townName: string, reportUnknown: ReportUnknown): SpendingRead {
  const lines = district.spending_lines;
  const linesByCategory = new Map<SchoolSpendingCategory, { label: string; amount: number }[]>();

  /** Adds an amount to a category, under a label for its tooltip. */
  function add(category: SchoolSpendingCategory, label: string, amount: number): void {
    const categoryLines = linesByCategory.get(category) ?? [];
    categoryLines.push({ label, amount });
    linesByCategory.set(category, categoryLines);
  }

  for (const line of lines) {
    const isDeduction = line.description.trim().startsWith(DEDUCT_PREFIX);
    if (!isOperatingItem(line) && !isDeduction) {
      continue;
    }

    const account = line.account ?? '';
    const category = categoryOfAccount(account);
    if (!category) {
      reportUnknown({ kind: 'school account', name: `${account} ${line.description.trim()}` });
    }

    const amount = line.amount_2025_26 ?? 0;
    add(category ?? 'other', shortLabel(line.description), isDeduction ? -amount : amount);
  }

  add('grantPrograms', GRANTS_TOTAL_LABEL, amountLabeled(lines, GRANTS_TOTAL_LABEL) ?? 0);
  add('debtService', DEBT_TOTAL_LABEL, amountLabeled(lines, DEBT_TOTAL_LABEL) ?? 0);

  const totals = [...linesByCategory.entries()]
    .map(([category, categoryLines]) => ({
      category,
      amount: categoryLines.reduce((total, line) => total + line.amount, 0),
      largestLines: categoryLines
        .filter((line) => line.amount > 0 && !line.label.startsWith(TOTAL_PREFIX))
        .sort((first, second) => second.amount - first.amount)
        .slice(0, LARGEST_LINES_KEPT),
    }))
    .filter((total) => total.amount > 0)
    .sort((first, second) => second.amount - first.amount);

  const printedTotal = amountLabeled(lines, NET_TOTAL_LABEL);
  const sum = totals.reduce((total, line) => total + line.amount, 0);
  if (printedTotal === null || Math.abs(sum - printedTotal) > DOLLAR_TOLERANCE) {
    throw new Error(`${townName} schools: spending adds up to ${sum}, but the budget prints ${printedTotal}.`);
  }

  // The grants and debt funds are one line each above, so their own lines take its place.
  const listed = new Map(linesByCategory).set('grantPrograms', grantLines(lines)).set('debtService', debtLines(lines));

  return {
    totals,
    lines: Object.fromEntries(
      totals.map(({ category, amount }) => [category, linesAddingUpTo(amount, listed.get(category) ?? [])]),
    ),
  };
}

/** The latest of the state's per-pupil amounts, which is the budgeted one for the school year. */
function costPerPupilOf(district: SchoolDistrict, sourceOfPath: SourceOfPath): SchoolBudget['costPerPupil'] {
  const table = district.cost_per_pupil_tges?.budgetary_cost_per_pupil;
  const latest = Object.values(table?.per_pupil ?? {}).at(-1);

  return table && latest ? { value: latest.value, sources: [sourceOfPath(table.file)] } : null;
}

/** A district's budget, and every line of it. */
export type SchoolsRead = { budget: SchoolBudget; lines: SchoolBudgetLines };

/**
 * The site's `SchoolBudget` for a collected school district, and its lines. Takes the district's entry, the town's
 * name, for error messages, a function that gives the source of a file the entry cites, and one that is told of
 * each account the site does not know. Throws if the spending does not add up to the printed total, if the
 * revenues the site splits out add up to more than it, or if the district has no grades and no note that it
 * runs no schools.
 */
export function schoolBudgetFrom(
  district: SchoolDistrict,
  townName: string,
  sourceOfPath: SourceOfPath,
  reportUnknown: ReportUnknown,
): SchoolsRead {
  if (district.grades === null && district.no_schools_note === undefined) {
    throw new Error(`${townName} schools: the district has no grades, and no note that it runs no schools.`);
  }

  const { totals: spending, lines: spendingLines } = spendingOf(district, townName, reportUnknown);
  const total = spending.reduce((sum, line) => sum + line.amount, 0);
  const generalFund = district.revenues_general_fund;
  const known = generalFund.local_levy_total + generalFund.state_aid + generalFund.fund_balance_and_other_sources;
  if (known > total + DOLLAR_TOLERANCE) {
    throw new Error(`${townName} schools: the levy, state aid and reserves add up to more than the budget.`);
  }

  const budget: SchoolBudget = {
    district: district.district,
    grades: district.grades?.label ?? null,
    lastGrade: district.grades?.last ?? null,
    townShare: district.town_share
      ? { value: district.town_share.value, sources: [sourceOfPath(district.town_share.source)] }
      : null,
    schoolYear: district.year.split(' ')[0].replace('-', '–'),
    // The entry names the file first, then describes it in parentheses.
    sources: [sourceOfPath(district.source.split(' (')[0])],
    total,
    revenues: {
      propertyTax: generalFund.local_levy_total,
      stateAid: generalFund.state_aid,
      reserves: generalFund.fund_balance_and_other_sources,
      other: Math.max(0, total - known),
    },
    spending,

    // A district that runs no schools prints zero, which costs cannot be divided by.

    // A district that runs no schools can still print the students that it pays other districts to teach. They are
    // not its own, so there is no cost per student to work out from them.
    enrolled: district.grades === null ? null : district.enrollment['On Roll Subtotal']?.['2025-26_estimate'] || null,
    costPerPupil: costPerPupilOf(district, sourceOfPath),
  };

  const revenueLines = revenueLinesOf(district);

  return {
    budget,
    lines: {
      revenues: {
        stateAid: linesAddingUpTo(budget.revenues.stateAid, revenueLines.stateAid),
        surplus: linesAddingUpTo(budget.revenues.reserves, revenueLines.surplus),
        otherRevenue: linesAddingUpTo(budget.revenues.other, revenueLines.otherRevenue),
      },
      spending: spendingLines,
    },
  };
}
