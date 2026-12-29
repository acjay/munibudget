/**
 * What local services cost, for the overview's stacked bars (see `WhoPays`): all of them together, or one body's alone,
 * for each resident, for each household or, for the schools, for each student. `serviceCost` gives a town's cost, split by who pays it and by
 * what it pays for, and `serviceDetails` lists what is in one part of either split.
 *
 * All the services together are split by body (see `townComparison.ts`). One body's cost is split into groups of the
 * categories in its budget, `USE_GROUPS`, because a bar cannot show a dozen parts legibly.
 *
 * ## Costs for each household
 *
 * These are the costs for each resident, times the town's residents for each household. A household is everyone who
 * lives in one home. Residents of dormitories, nursing homes, and other group quarters are in no household, but the
 * services' cost includes theirs, so it looks higher in a town with many of them (see `groupQuartersShare`).
 *
 * ## Costs for each student
 *
 * These count only the town's own school district: its whole budget, divided by its students. That matches the other
 * figures per student on the site. A regional district that teaches the town's older students is left out, because no source says
 * how many of its students come from the town. Costs for each resident count both districts.
 */

import type {
  AppropriationCategory,
  CountyTax,
  SchoolBudget,
  SchoolSpendingCategory,
  TownFacts,
} from '../data/townFacts.ts';
import { costDetails, COUNTY_TAX_LABELS, OTHER_SOURCES, type CostDetail, type CostPart } from './costDetails.ts';
import { propertyTaxByPayer, TAX_PAYER_LABELS, type TaxPayer } from './flows.ts';
import { APPROPRIATION_LABELS, SCHOOL_SPENDING_LABELS, type CategoryLabel } from './labels.ts';
import { SOURCE_LABELS, type FlowSource, type SpendingBody } from './localFlow.ts';
import { canExplainGap, costPerResident, PAYERS, type Payer } from './townComparison.ts';
import { passedToSchoolsShare, schoolDistrictsOf, townShareOf } from './townFigures.ts';

/** The services that the bars show: all of them, or one body's. */
export type ServiceScope = 'all' | 'schools' | 'town' | 'county';

/** What a cost is divided by: the town's residents, its households, or its school district's students. */
export type CostBasis = 'resident' | 'household' | 'student';

/** The bases that a body's money is worked out in. A cost for each household is worked out from the one for each resident. */
type MoneyBasis = Exclude<CostBasis, 'household'>;

/** What a service costs a town in a year, in dollars for each resident or student: the same total split in two ways. */
export type ServiceCost = { total: number; byPayer: Record<Payer, number>; byUse: Record<string, number> };

/** The name and description of each group of payers. */
export const PAYER_LABELS: Record<Payer, CategoryLabel> = {
  homes: {
    name: 'Homes and apartments',
    description: 'Property tax on houses, condominiums, and apartment buildings.',
  },
  businesses: {
    name: 'Businesses and land',
    description: 'Property tax on commercial and industrial property, vacant land, and farms.',
  },
  stateAid: { name: 'State aid', description: 'Formula aid to the schools and the town.' },
  other: {
    name: 'Fees, savings, grants, and the rest',
    description: 'Fees and permits, money left from past years, grants, payments in lieu of taxes, and other revenue.',
  },
};

/** The name and description of each body's part of all the services together. */
export const BODY_PART_LABELS: Record<SpendingBody, CategoryLabel> = {
  schools: { name: 'Schools', description: 'The school budget, or its property tax.' },
  town: { name: 'Town, with library', description: 'The town’s budget, or its property tax.' },
  county: { name: 'County', description: 'The town’s share of county property tax.' },
  districts: {
    name: 'Special districts',
    description: 'Taxes for one service, such as fire protection, charged only in the district.',
  },
};

/** A group of the categories in a body's budget, which makes one part of its bar. */
export type UseGroup = { key: string; name: string; description: string; categories: string[] };

/** The part of a bar for a budget that is not collected, so that only its property tax is known. */
export const UNKNOWN_USE = 'unknown';

const UNKNOWN_GROUP: UseGroup = {
  key: UNKNOWN_USE,
  name: 'Not known',
  description: 'Property tax for a budget that is not collected yet, so what it pays for is not known.',
  categories: [],
};

const SCHOOL_GROUPS: (UseGroup & { categories: SchoolSpendingCategory[] })[] = [
  {
    key: 'teaching',
    name: 'Teaching and student support',
    description: 'Classes, special education, nurses, and guidance.',
    categories: ['instruction', 'specialEducation', 'studentSupport'],
  },
  {
    key: 'staffBenefits',
    name: 'Employee benefits',
    description: 'Health insurance, pensions, and Social Security for staff.',
    categories: ['benefits'],
  },
  {
    key: 'operations',
    name: 'Administration, buildings, and buses',
    description: 'Running the district and its schools.',
    categories: ['administration', 'buildings', 'transportation'],
  },
  {
    key: 'projects',
    name: 'Debt and building projects',
    description: 'Payments for past construction, and money for new projects and equipment.',
    categories: ['debtService', 'capital'],
  },
  {
    key: 'elsewhere',
    name: 'Students taught elsewhere',
    description: 'Tuition paid to other schools, and payments to charter schools.',
    categories: ['tuition', 'charterSchools'],
  },
  {
    key: 'passedOn',
    name: 'Money each school spends',
    description: 'Passed on to schools with budgets of their own, so how it is spent is not known.',
    categories: ['schoolBudgets'],
  },
  {
    key: 'rest',
    name: 'Grant programs and other',
    description: 'Programs paid for by grants, food services, and community programs.',
    categories: ['grantPrograms', 'other'],
  },
];

const TOWN_GROUPS: (UseGroup & { categories: AppropriationCategory[] })[] = [
  {
    key: 'safety',
    name: 'Police, fire, and EMS',
    description: 'Police, dispatch, fire protection, and ambulances.',
    categories: ['police', 'fireAndEms'],
  },
  {
    key: 'staffCosts',
    name: 'Insurance and pensions',
    description: 'Health insurance and pensions for the staff of every department, and liability insurance.',
    categories: ['insurance', 'pensions'],
  },
  {
    key: 'community',
    name: 'Public works, parks, and library',
    description: 'Streets, trash, parks, recreation, and the public library.',
    categories: ['publicWorks', 'parksAndRecreation', 'library'],
  },
  {
    key: 'projects',
    name: 'Debt and projects',
    description: 'Payments for past projects, and projects paid for this year.',
    categories: ['debtService', 'capital'],
  },
  {
    key: 'government',
    name: 'Administration and utilities',
    description: 'Running the town’s government, and its electricity, gas, water, and phones.',
    categories: ['generalGovernment', 'utilities'],
  },
  {
    key: 'rest',
    name: 'Unpaid taxes, grants, and other',
    description: 'A reserve for property taxes that may go unpaid, programs paid for by grants, and other spending.',
    categories: ['uncollectedTaxReserve', 'grantFundedPrograms', 'other'],
  },
];

const COUNTY_GROUPS: (UseGroup & { categories: CountyTax['kind'][] })[] = (
  Object.keys(COUNTY_TAX_LABELS) as CountyTax['kind'][]
).map((kind) => ({ key: kind, ...COUNTY_TAX_LABELS[kind], categories: [kind] }));

/** The groups that each body's bar shows, in order. */
export const USE_GROUPS: Record<Exclude<ServiceScope, 'all'>, UseGroup[]> = {
  schools: [...SCHOOL_GROUPS, UNKNOWN_GROUP],
  town: [...TOWN_GROUPS, UNKNOWN_GROUP],
  county: COUNTY_GROUPS,
};

/** One body's money, in dollars for each resident or student. */
type BodyMoney = {
  propertyTax: number;

  /** The rest of its revenue, by source. */
  sources: Partial<Record<FlowSource, number>>;

  /** Its spending, or null if its budget is not collected. */
  uses: { category: string; amount: number }[] | null;
};

/** The schools' money, or null for a cost per student in a town whose district has none. */
function schoolMoney(facts: TownFacts, basis: MoneyBasis): BodyMoney | null {
  const own = facts.schools;
  if (basis === 'student' && !own?.enrolled) {
    return null;
  }

  if (!own) {
    return { propertyTax: facts.levy.schools / facts.population.value, sources: {}, uses: null };
  }

  // Each district that counts, with what its dollars are multiplied by.
  const districts =
    basis === 'student'
      ? [{ district: own, weight: 1 / (own.enrolled ?? 1) }]
      : schoolDistrictsOf(facts).map((district) => ({
          district,
          weight: townShareOf(district) / facts.population.value,
        }));
  const sumOf = (amountOf: (district: SchoolBudget) => number): number =>
    districts.reduce((sum, { district, weight }) => sum + amountOf(district) * weight, 0);

  return {
    propertyTax: sumOf(({ revenues }) => revenues.propertyTax),
    sources: {
      stateAid: sumOf(({ revenues }) => revenues.stateAid),
      surplus: sumOf(({ revenues }) => revenues.reserves),
      otherRevenue: sumOf(({ revenues }) => revenues.other),
    },
    uses: (Object.keys(SCHOOL_SPENDING_LABELS) as SchoolSpendingCategory[]).map((category) => ({
      category,
      amount: sumOf(({ spending }) => spending.find((line) => line.category === category)?.amount ?? 0),
    })),
  };
}

/** The town's own money, for each resident. */
function townMoney({ budget, levy, population }: TownFacts): BodyMoney {
  if (!budget) {
    return { propertyTax: (levy.town + levy.library) / population.value, sources: {}, uses: null };
  }

  const money: BodyMoney = {
    propertyTax: 0,
    sources: {},
    uses: budget.appropriations.map(({ category, amount }) => ({
      category,
      amount: amount / population.value,
    })),
  };
  for (const { category, amount } of budget.revenues) {
    if (category === 'propertyTax') {
      money.propertyTax += amount / population.value;
    } else {
      money.sources[category] = (money.sources[category] ?? 0) + amount / population.value;
    }
  }

  return money;
}

/** The county's property tax on the town, for each resident. */
function countyMoney({ levy, population }: TownFacts): BodyMoney {
  return {
    propertyTax: levy.county / population.value,
    sources: {},

    // State aid pays part of the county's main tax in a few towns, so the town's owners pay only the rest.
    uses: levy.countyTaxes.map(({ kind, levy: tax }) => ({
      category: kind,
      amount: (kind === 'general' ? tax - levy.countyStateAid : tax) / population.value,
    })),
  };
}

/** A body's money, or null if there is none on this basis. Only the schools have costs per student. */
function moneyOf(facts: TownFacts, scope: Exclude<ServiceScope, 'all'>, basis: MoneyBasis): BodyMoney | null {
  switch (scope) {
    case 'schools':
      return schoolMoney(facts, basis);
    case 'town':
      return basis === 'student' ? null : townMoney(facts);
    case 'county':
      return basis === 'student' ? null : countyMoney(facts);
  }
}

/** The property tax that pays for a service, in dollars for each resident or student; zero if it has no such cost. */
export function propertyTaxOf(facts: TownFacts, scope: Exclude<ServiceScope, 'all'>, basis: MoneyBasis): number {
  return moneyOf(facts, scope, basis)?.propertyTax ?? 0;
}

/** A property tax by the kind of property that pays it. */
function taxByPayer(facts: TownFacts, tax: number): Record<TaxPayer, number> {
  return Object.fromEntries(propertyTaxByPayer(tax, facts.taxBaseShares)) as Record<TaxPayer, number>;
}

/** The number of households in a town, which is how many homes someone lives in; zero if the Census gives none. */
export function householdCount({ demographics }: TownFacts): number {
  return demographics.shares.marriedCouples?.whole ?? 0;
}

/** The town's residents for each of its households, or null for a town without any. */
export function residentsPerHousehold(facts: TownFacts): number | null {
  const households = householdCount(facts);

  return households > 0 ? facts.population.value / households : null;
}

/**
 * About what share of a town's residents live in group quarters, such as dormitories and nursing homes, rather than in
 * households, as a fraction. It is what the average size of a household leaves out, so it is never exact.
 */
export function groupQuartersShare(facts: TownFacts): number {
  const averageSize = facts.demographics.householdSize?.value;
  const residents = residentsPerHousehold(facts);

  return averageSize && residents ? Math.max(0, 1 - averageSize / residents) : 0;
}

/** Amounts multiplied by a factor, by the same keys. */
function scaled<Key extends string>(amounts: Record<Key, number>, factor: number): Record<Key, number> {
  return Object.fromEntries(Object.entries<number>(amounts).map(([key, amount]) => [key, amount * factor])) as Record<
    Key,
    number
  >;
}

/** The kinds of property in each group of payers. */
export const PROPERTY_OF_PAYER: Record<'homes' | 'businesses', TaxPayer[]> = {
  homes: ['homes', 'apartments'],
  businesses: ['businesses', 'otherProperty'],
};

/**
 * What a service costs in a town. Null if the town has no such cost: a cost per student for anything but the schools,
 * or in a town whose district runs none. For a town with a missing budget, it is a minimum.
 */
export function serviceCost(facts: TownFacts, scope: ServiceScope, basis: CostBasis): ServiceCost | null {
  if (basis === 'household') {
    const cost = serviceCost(facts, scope, 'resident');
    const factor = residentsPerHousehold(facts);

    if (!cost || factor === null) {
      return null;
    }

    return {
      total: cost.total * factor,
      byPayer: scaled(cost.byPayer, factor),
      byUse: scaled(cost.byUse, factor),
    };
  }

  if (scope === 'all') {
    const cost = basis === 'resident' ? costPerResident(facts) : null;

    return cost && { total: cost.total, byPayer: cost.byPayer, byUse: cost.byBody };
  }

  const money = moneyOf(facts, scope, basis);
  if (!money) {
    return null;
  }

  const taxes = taxByPayer(facts, money.propertyTax);
  const byPayer: Record<Payer, number> = {
    homes: taxes.homes + taxes.apartments,
    businesses: taxes.businesses + taxes.otherProperty,
    stateAid: money.sources.stateAid ?? 0,
    other: OTHER_SOURCES.reduce((sum, source) => sum + (money.sources[source] ?? 0), 0),
  };
  const uses = money.uses;

  return {
    total: PAYERS.reduce((sum, payer) => sum + byPayer[payer], 0),
    byPayer,
    byUse: uses
      ? Object.fromEntries(
          USE_GROUPS[scope].map(({ key, categories }) => [
            key,
            uses.filter((use) => categories.includes(use.category)).reduce((sum, use) => sum + use.amount, 0),
          ]),
        )
      : { [UNKNOWN_USE]: money.propertyTax },
  };
}

/** The name and description of a category in a body's budget. */
export function labelOfUse(scope: Exclude<ServiceScope, 'all'>, category: string): CategoryLabel {
  switch (scope) {
    case 'schools':
      return SCHOOL_SPENDING_LABELS[category as SchoolSpendingCategory];
    case 'town':
      return APPROPRIATION_LABELS[category as AppropriationCategory];
    case 'county':
      return COUNTY_TAX_LABELS[category as CountyTax['kind']];
  }
}

/** Whether a part of a bar is a group of payers, rather than something that the money pays for. */
export function isPayer(part: string): part is Payer {
  return PAYERS.some((payer) => payer === part);
}

/**
 * What a part of a service's bar is made of, largest first, without anything that is zero. Takes the part's key: a
 * `Payer`, or a key of `ServiceCost.byUse`. Null if the budget that would say is not collected.
 */
export function serviceDetails(
  facts: TownFacts,
  scope: ServiceScope,
  basis: CostBasis,
  part: string,
): CostDetail[] | null {
  if (basis === 'household') {
    const details = serviceDetails(facts, scope, 'resident', part);
    const factor = residentsPerHousehold(facts);

    if (!details || factor === null) {
      return null;
    }

    return details.map((detail) => ({ ...detail, amount: detail.amount * factor }));
  }

  if (scope === 'all') {
    return costDetails(facts, part as CostPart);
  }

  const money = moneyOf(facts, scope, basis);
  if (!money) {
    return null;
  }

  const sourceDetail = (source: FlowSource): CostDetail => ({
    key: source,
    ...SOURCE_LABELS[source],
    amount: money.sources[source] ?? 0,
  });
  let details: CostDetail[];

  if (part === 'homes' || part === 'businesses') {
    const taxes = taxByPayer(facts, money.propertyTax);
    details = PROPERTY_OF_PAYER[part].map((payer) => ({
      key: payer,
      ...TAX_PAYER_LABELS[payer],
      amount: taxes[payer],
    }));
  } else if (part === 'stateAid') {
    details = [sourceDetail('stateAid')];
  } else if (part === 'other') {
    details = OTHER_SOURCES.map(sourceDetail);
  } else if (money.uses) {
    const categories = USE_GROUPS[scope].find((group) => group.key === part)?.categories ?? [];
    details = money.uses
      .filter((use) => categories.includes(use.category))
      .map((use) => ({ key: use.category, ...labelOfUse(scope, use.category), amount: use.amount }));
  } else {
    return null;
  }

  return details.filter((detail) => detail.amount !== 0).sort((first, second) => second.amount - first.amount);
}

/** Whether a town's schools have budgets of their own, which hide most of what is spent on teaching. */
export function hasSchoolBudgets(facts: TownFacts): boolean {
  return passedToSchoolsShare(facts) > 0;
}

/** Whether part of what a service costs in a town is missing, because a budget is not collected. */
export function isMinimumCost(facts: TownFacts, scope: ServiceScope): boolean {
  switch (scope) {
    case 'all':
      return !canExplainGap(facts);
    case 'schools':
      return facts.schools === null;
    case 'town':
      return facts.budget === null;
    case 'county':
      return false;
  }
}

/**
 * Whether a town's details for a part of a service can be set against another town's. They cannot if its budget is
 * missing, unless the part is a property tax, or if its schools spend budgets of their own.
 */
export function areDetailsComparable(facts: TownFacts, scope: ServiceScope, part: string): boolean {
  // Special districts have a town's own names, so there is nothing to set them against.
  if (part === 'districts') {
    return false;
  }

  if (part === 'schools' || (scope === 'schools' && !isPayer(part))) {
    return facts.schools !== null && !hasSchoolBudgets(facts);
  }

  if (part === 'town') {
    return facts.budget !== null;
  }

  return part === 'homes' || part === 'businesses' || part === 'county' || !isMinimumCost(facts, scope);
}
