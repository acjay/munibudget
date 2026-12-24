/**
 * The names and short explanations the page shows for each category, and how it formats money.
 */

import type { LevyComponent, PropertyClass, RevenueSource, SpendingFunction } from '../data/types.ts';

/** A category's name on the page, and a sentence on what it covers, for tooltips and tables. */
export type CategoryLabel = {
  name: string;
  description: string;
};

export const LEVY_LABELS: Record<LevyComponent, CategoryLabel> = {
  school: { name: 'Schools', description: 'The local school district’s levy.' },
  municipal: { name: 'Town', description: 'The town’s own budget: police, public works, parks and more.' },
  county: { name: 'County', description: 'The county’s levy, shared among its towns by property value.' },
  library: { name: 'Library', description: 'The public library, which has its own line on the tax bill.' },
  openSpace: { name: 'Open space', description: 'The town and county open space trust funds.' },
};

export const PROPERTY_CLASS_LABELS: Record<PropertyClass, CategoryLabel> = {
  homes: { name: 'Homes', description: 'Houses with one to four families (property class 2).' },
  apartments: { name: 'Apartments', description: 'Buildings with five or more apartments (class 4C).' },
  commercial: { name: 'Commercial', description: 'Stores, offices and other businesses (class 4A).' },
  industrial: { name: 'Industrial', description: 'Factories and warehouses (class 4B).' },
  other: { name: 'Other', description: 'Vacant land and farms (classes 1, 3A and 3B).' },
};

export const REVENUE_LABELS: Record<RevenueSource, CategoryLabel> = {
  propertyTax: { name: 'Property tax', description: 'The town’s share of the property tax.' },
  surplus: { name: 'Surplus used', description: 'Money left over from past years, spent this year.' },
  localRevenues: { name: 'Fees and permits', description: 'Fees, permits, fines, court costs and interest.' },
  pilots: {
    name: 'Payments in lieu of taxes',
    description: 'Paid by developments with tax exemptions, instead of property tax. Schools get none of it.',
  },
  stateAid: { name: 'State aid', description: 'Formula aid from the state (CMPTRA and Energy Receipts Tax).' },
  grants: { name: 'Grants', description: 'Grants for specific programs, each matched by spending on it.' },
  otherRevenue: { name: 'Other', description: 'Other revenue, such as shared-service payments from other towns.' },
};

export const SPENDING_LABELS: Record<SpendingFunction, CategoryLabel> = {
  police: { name: 'Police', description: 'The police department’s salaries and costs.' },
  fireAndEms: { name: 'Fire and EMS', description: 'Fire protection and emergency medical services.' },
  publicWorks: { name: 'Public works', description: 'Streets, trash and recycling, buildings and grounds.' },
  parksAndRecreation: { name: 'Parks and recreation', description: 'Parks, fields and recreation programs.' },
  generalGovernment: {
    name: 'General government',
    description: 'Administration, finance, the clerk, tax assessment, legal and engineering.',
  },
  insurance: { name: 'Insurance', description: 'Employee health benefits and liability insurance.' },
  pensions: { name: 'Pensions', description: 'State pension contributions and Social Security.' },
  utilities: { name: 'Utilities', description: 'Electricity, gas, water and phones for town buildings.' },
  debtService: { name: 'Debt service', description: 'Payments on bonds and notes for past projects.' },
  capital: { name: 'Capital projects', description: 'Projects paid for in cash this year, rather than borrowed.' },
  uncollectedTaxReserve: {
    name: 'Reserve for uncollected taxes',
    description: 'Set aside by state law, for taxes that may go unpaid.',
  },
  grantFundedPrograms: { name: 'Grant-funded programs', description: 'Programs paid for by the grants above.' },
};

const COMPACT_MONEY = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

const WHOLE_MONEY = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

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

/** A fraction as a whole percentage, e.g. 0.574 as 57%. */
export function formatPercent(fraction: number): string {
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
