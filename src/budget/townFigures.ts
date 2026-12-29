/**
 * Figures worked out from a town's facts (see `src/data/townFacts.ts`) for the page: how property tax
 * on housing splits between homes and apartment buildings, next to where residents live; how a school
 * budget splits between the costs the state counts in its cost per pupil and the others; and which
 * sources a group of figures came from.
 *
 * Each function names the years it combines, because a town's facts can come from different years.
 */

import type {
  SchoolBudget,
  SchoolSpendingCategory,
  SpecialDistrict,
  SpecialDistrictKind,
  TownFacts,
} from '../data/townFacts.ts';

/**
 * The school spending categories the state leaves out of its cost per pupil (the Taxpayers' Guide to
 * Education Spending's budgetary cost per pupil), so that districts can be compared: costs that depend
 * on when a district built, how far its students travel, or how many it places elsewhere.
 */
export const LEFT_OUT_OF_STATE_COST = new Set<SchoolSpendingCategory>([
  'debtService',
  'capital',
  'transportation',
  'tuition',
  'grantPrograms',
]);

/** A school budget's categories split into those the state counts in its cost per pupil and the rest. */
export type SchoolCostGroups<Line> = { countedByState: Line[]; leftOutByState: Line[] };

/** Splits a school budget's category totals by whether the state counts them, keeping their order. */
export function groupByStateCost<Line extends { category: SchoolSpendingCategory }>(
  lines: Line[],
): SchoolCostGroups<Line> {
  return {
    countedByState: lines.filter((line) => !LEFT_OUT_OF_STATE_COST.has(line.category)),
    leftOutByState: lines.filter((line) => LEFT_OUT_OF_STATE_COST.has(line.category)),
  };
}

/** The fraction of taxable value that is housing: homes and apartment buildings. */
export function residentialShareOfTaxBase(facts: TownFacts): number {
  return facts.taxBaseShares.homes + facts.taxBaseShares.apartments;
}

/** How property tax on housing splits between homes and apartment buildings, and where residents live. */
export type ResidentialTaxFigures = {
  /** All property tax paid on housing, to every body: the town, the schools and the county. */
  residentialTax: number;

  /** The fractions of that tax paid on homes and on apartment buildings. */
  homesShareOfTax: number;
  apartmentsShareOfTax: number;

  /** The fractions of residents in homes or apartments who live in each. */
  homesShareOfResidents: number;
  apartmentsShareOfResidents: number;

  /** Property tax on homes per resident of a home, and on apartment buildings per resident of one. */
  homesTaxPerResident: number;
  apartmentsTaxPerResident: number;
};

/**
 * How property tax on housing splits between homes and apartment buildings, next to how residents
 * split between them. It combines the levy's year, the tax base shares' year and the Census years.
 * Throws if no residents live in either, as no share or figure per resident can be worked out.
 */
export function residentialTaxFigures(facts: TownFacts): ResidentialTaxFigures {
  const { homes, apartments } = facts.taxBaseShares;
  const inHomes = facts.residents.inHomes.estimate;
  const inApartments = facts.residents.inApartments.estimate;
  if (inHomes <= 0 || inApartments < 0) {
    throw new Error(`${facts.place} has no Census count of residents in homes to divide its tax by.`);
  }

  const homesTax = facts.levy.total * homes;
  const apartmentsTax = facts.levy.total * apartments;
  const residentialTax = homesTax + apartmentsTax;
  const residentsInHousing = inHomes + inApartments;

  return {
    residentialTax,
    homesShareOfTax: homesTax / residentialTax,
    apartmentsShareOfTax: apartmentsTax / residentialTax,
    homesShareOfResidents: inHomes / residentsInHousing,
    apartmentsShareOfResidents: inApartments / residentsInHousing,
    homesTaxPerResident: homesTax / inHomes,
    apartmentsTaxPerResident: inApartments > 0 ? apartmentsTax / inApartments : 0,
  };
}

/** All of a town's special districts' levies, in dollars; zero for a town with none. */
export function specialDistrictsLevy(facts: TownFacts): number {
  return facts.levy.districts.reduce((total, district) => total + district.levy, 0);
}

/** A special district whose tax falls on homes, at least in part, so that residents pay it. */
export type ResidentPaidDistrict = SpecialDistrict & { kind: Exclude<SpecialDistrictKind, 'improvement'> };

/**
 * A town's special districts that residents pay for: fire, garbage and water districts, and those whose names
 * do not say what they are for, since nothing shows that only businesses pay them. Improvement districts
 * are left out, as they cover business areas and appear to be paid for by businesses. The figures per
 * resident count only these districts, while the town's totals count all of them.
 */
export function residentPaidDistricts(facts: TownFacts): ResidentPaidDistrict[] {
  return facts.levy.districts.filter((district): district is ResidentPaidDistrict => district.kind !== 'improvement');
}

/**
 * The school districts that a town pays for, whose budgets are collected: usually one, or two for a town whose
 * older students go to a regional district, with the one for its younger students first.
 */
export function schoolDistrictsOf(facts: TownFacts): SchoolBudget[] {
  return [facts.schools, facts.regionalSchools].filter((district): district is SchoolBudget => district !== null);
}

/** The part of a school district's costs that the town pays, as a fraction: all of them, unless other towns share it. */
export function townShareOf(district: SchoolBudget): number {
  return district.townShare?.value ?? 1;
}

/**
 * What the town pays for schools in a year, in dollars: the whole budget of each of its districts, or the
 * town's share of it for a district that several towns share. A town whose school budget is not collected counts
 * its school property tax instead, so its cost is a minimum.
 */
export function schoolCost(facts: TownFacts): number {
  return facts.schools
    ? schoolDistrictsOf(facts).reduce((total, district) => total + district.total * townShareOf(district), 0)
    : facts.levy.schools;
}

/**
 * What the town pays for one category of school spending in a year, in dollars, across its districts, counted as
 * `schoolCost` does. Null for a town whose school budget is not collected.
 */
export function schoolCategoryCost(facts: TownFacts, category: SchoolSpendingCategory): number | null {
  if (!facts.schools) {
    return null;
  }

  return schoolDistrictsOf(facts).reduce((total, district) => {
    const line = district.spending.find((candidate) => candidate.category === category);

    return total + (line?.amount ?? 0) * townShareOf(district);
  }, 0);
}

/**
 * The share of the schools' cost that a town's districts pass on to each school to spend, as a fraction. New Jersey has some
 * districts, mostly in cities, whose schools have their own budgets. How those are spent is not in the district's
 * budget, so a town with a share above zero looks as if it spends little on teaching.
 */
export function passedToSchoolsShare(facts: TownFacts): number {
  return (schoolCategoryCost(facts, 'schoolBudgets') ?? 0) / schoolCost(facts);
}

/** Whether a budget is missing, so that the town's totals count only property tax for it and are minimums. */
export function isMissingBudget(facts: TownFacts): boolean {
  return facts.budget === null || facts.schools === null;
}

/**
 * What the schools, the town, the county and the special districts together cost the town in a year, in
 * dollars: the school districts' budgets (see `schoolCost`), the town's budget, the town's share of county property tax, and
 * all its special districts' levies. A town whose budget is not collected counts its own property tax,
 * with its library's, instead, so its total is a minimum.
 */
export function combinedLocalBudget(facts: TownFacts): number {
  const townAmount = facts.budget ? facts.budget.total : facts.levy.town + facts.levy.library;

  return schoolCost(facts) + townAmount + facts.levy.county + specialDistrictsLevy(facts);
}
