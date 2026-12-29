/**
 * The names and short explanations the page shows for each category, and how it formats money.
 */

import type { AppropriationCategory, RevenueCategory, SchoolSpendingCategory } from '../data/townFacts.ts';

/** A category's name on the page, and a sentence on what it covers, for tooltips and tables. */
export type CategoryLabel = {
  name: string;
  description: string;
};

/** The bodies that levy property tax, in the order the page shows them, which also sets their colors. */
export type LevyBody = 'schools' | 'town' | 'county' | 'library';

export const LEVY_BODY_ORDER: LevyBody[] = ['schools', 'town', 'county', 'library'];

/** Every body the page gives a color: those on the general tax bill, and the special districts. */
export type LocalBody = LevyBody | 'districts';

/** The bodies in the order of the stylesheet's colors, `--series-1` and on. */
const BODY_COLOR_ORDER: LocalBody[] = [...LEVY_BODY_ORDER, 'districts'];

/** The CSS color of a body, the same everywhere on the page. */
export function colorOfBody(body: LocalBody): string {
  return `var(--series-${BODY_COLOR_ORDER.indexOf(body) + 1})`;
}

export const LEVY_BODY_LABELS: Record<LevyBody, CategoryLabel> = {
  schools: { name: 'Schools', description: 'The school district’s levy.' },
  town: { name: 'Town', description: 'The town’s own levy: police, public works, parks, and the rest of its budget.' },
  county: { name: 'County', description: 'The county’s levies, shared among its towns by property value.' },
  library: { name: 'Library', description: 'The public library, which has its own line on the tax bill.' },
};

export const REVENUE_LABELS: Record<RevenueCategory, CategoryLabel> = {
  propertyTax: { name: 'Property tax', description: 'The town’s property tax levy, including the library’s.' },
  surplus: { name: 'Surplus used', description: 'Money left over from past years, spent this year.' },
  localRevenues: {
    name: 'Fees and permits',
    description: 'Licenses, fees, permits, fines, court costs, and interest.',
  },
  stateAid: { name: 'State aid', description: 'Formula aid from the state, such as the Energy Receipts Tax.' },
  grants: { name: 'Grants', description: 'Grants for specific programs, each matched by spending on it.' },
  pilots: {
    name: 'Payments in lieu of taxes',
    description: 'Paid by developments with tax exemptions, instead of property tax. Schools get none of it.',
  },
  otherRevenue: { name: 'Other revenue', description: 'Other revenue, such as payments from other agencies.' },
};

export const APPROPRIATION_LABELS: Record<AppropriationCategory, CategoryLabel> = {
  police: { name: 'Police', description: 'The police department and dispatch.' },
  fireAndEms: { name: 'Fire and EMS', description: 'Fire protection, hydrants, and emergency medical services.' },
  publicWorks: { name: 'Public works', description: 'Streets, trash and recycling, and buildings and grounds.' },
  parksAndRecreation: { name: 'Parks and recreation', description: 'Parks, fields, and recreation programs.' },
  generalGovernment: {
    name: 'General government',
    description: 'Administration, the council, finance, the clerk, tax assessment, legal, engineering, and the court.',
  },
  library: { name: 'Library', description: 'The public library.' },
  insurance: { name: 'Insurance', description: 'Employee health benefits and liability insurance.' },
  pensions: { name: 'Pensions', description: 'State pension contributions and Social Security.' },
  utilities: { name: 'Utilities', description: 'Electricity, gas, water, phones, and street lighting.' },
  debtService: { name: 'Debt payments', description: 'Payments on bonds and notes for past projects.' },
  capital: { name: 'Projects paid in cash', description: 'Capital projects paid for this year, rather than borrowed.' },
  uncollectedTaxReserve: {
    name: 'Reserve for unpaid taxes',
    description: 'Set aside by state law, for property taxes that may go unpaid.',
  },
  grantFundedPrograms: { name: 'Grant programs', description: 'Programs paid for by the grants above.' },
  other: { name: 'Other', description: 'Spending that fits none of the other groups.' },
};

export const SCHOOL_SPENDING_LABELS: Record<SchoolSpendingCategory, CategoryLabel> = {
  instruction: {
    name: 'Classroom instruction',
    description: 'Teachers and classes, including basic skills, bilingual education, activities, and athletics.',
  },
  specialEducation: {
    name: 'Special education',
    description: 'Special education classes and aides, therapy, and the child study teams.',
  },
  tuition: {
    name: 'Tuition for students placed elsewhere',
    description:
      'Tuition paid to other schools for students the district places there: mostly for special education, or, in a district without all the grades, for those it does not teach.',
  },
  studentSupport: {
    name: 'Student support',
    description: 'Nurses, guidance, attendance, curriculum, school libraries, and teacher training.',
  },
  administration: {
    name: 'Administration',
    description: 'The district office, school principals, the business office, and its computers.',
  },
  buildings: { name: 'Buildings', description: 'Running, cleaning, heating, and maintaining the schools.' },
  transportation: { name: 'Buses', description: 'Taking students to school and to programs elsewhere.' },
  benefits: { name: 'Employee benefits', description: 'Health insurance, pensions, and Social Security for staff.' },
  capital: { name: 'Building projects', description: 'Equipment and construction, and money set aside for them.' },
  debtService: { name: 'Debt payments', description: 'Payments on bonds for past school construction.' },
  grantPrograms: {
    name: 'Grant programs',
    description: 'Programs paid for by state and federal grants, such as state-funded preschool and special education.',
  },
  schoolBudgets: {
    name: 'Money each school spends',
    description:
      'Money that the district passes on to its schools, each with a budget of its own, for teachers, support, and more. The district’s budget does not say how they spend it.',
  },
  charterSchools: {
    name: 'Payments to charter schools',
    description:
      'Paid to charter schools, and in Camden to Renaissance schools, for the local students who attend them.',
  },
  other: { name: 'Other', description: 'Food services and community programs.' },
};

const COMPACT_MONEY = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

const WHOLE_MONEY = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

const MONEY_WITH_CENTS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const PERCENT = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 });

const RATE_PERCENT = new Intl.NumberFormat('en-US', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const PRECISE_PERCENT = new Intl.NumberFormat('en-US', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** An amount in compact form, e.g. $25M or $1.2M. */
export function formatMoneyCompact(amount: number): string {
  return COMPACT_MONEY.format(amount);
}

/** An amount in whole dollars, e.g. $13,875. */
export function formatMoney(amount: number): string {
  return WHOLE_MONEY.format(amount);
}

/** An amount in dollars and cents, e.g. $2.47. */
export function formatMoneyWithCents(amount: number): string {
  return MONEY_WITH_CENTS.format(amount);
}

/** The smallest fraction that rounds to 1%. */
const SMALLEST_WHOLE_PERCENT = 0.005;

/** A fraction as a whole percentage, e.g. 0.574 as 57%. One too small to round to 1% is "<1%", not 0%. */
export function formatPercent(fraction: number): string {
  if (fraction > 0 && fraction < SMALLEST_WHOLE_PERCENT) {
    return '<1%';
  }

  return PERCENT.format(fraction);
}

/** A fraction as a percentage to one decimal place, e.g. 0.7963 as 79.6%. */
export function formatPercentPrecise(fraction: number): string {
  return PRECISE_PERCENT.format(fraction);
}

/** A small rate as a percentage to two decimal places, e.g. 0.02462 as 2.46%. */
export function formatRate(fraction: number): string {
  return RATE_PERCENT.format(fraction);
}
