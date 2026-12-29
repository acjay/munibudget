/**
 * What is inside each part of the overview's stacked bars (see `WhoPays`): the kinds of spending in a body's budget, or
 * the kinds of money that a group of payers stands for. `costDetails` gives a part's details for a town, in dollars per
 * resident, which add up to the part (see `costPerResident`).
 */

import type { TownFacts } from '../data/townFacts.ts';
import { sourceId, TAX_PAYER_LABELS, type TaxPayer } from './flows.ts';
import { APPROPRIATION_LABELS, SCHOOL_SPENDING_LABELS, type CategoryLabel } from './labels.ts';
import {
  bodyId,
  buildLocalFlow,
  propertyTaxByPayerPerResident,
  SOURCE_LABELS,
  sourcePerResident,
  type FlowSource,
  type SpendingBody,
} from './localFlow.ts';
import type { Payer } from './townComparison.ts';
import { residentPaidDistricts, schoolCategoryCost } from './townFigures.ts';
import type { AppropriationCategory, CountyTax, SchoolSpendingCategory } from '../data/townFacts.ts';

/** A part of a stacked bar: a group of payers, or a body that spends. */
export type CostPart = Payer | SpendingBody;

/** One of the things that a part is made of. */
export type CostDetail = {
  /** A key that is the same for every town, so that towns can be compared. */
  key: string;
  name: string;
  description: string;

  /** The amount for each resident, in dollars; negative for state aid that is taken off a tax. */
  amount: number;
};

/** The sources grouped as `other` in the bars. */
export const OTHER_SOURCES: FlowSource[] = ['localRevenues', 'surplus', 'grants', 'pilots', 'otherRevenue'];

/** The county's taxes: a name and a description of each. */
export const COUNTY_TAX_LABELS: Record<CountyTax['kind'], { name: string; description: string }> = {
  general: { name: 'Main county tax', description: 'Pays for most of what the county does.' },
  library: { name: 'County library tax', description: 'Paid only by towns that use the county’s library.' },
  health: { name: 'County health tax', description: 'Pays for the county’s health services.' },
  openSpace: { name: 'County open space tax', description: 'Pays for parks, farmland, and historic places.' },
};

/** What makes up the county's part of all the services: its taxes, and the state aid that is taken off them. */
export const COUNTY_DETAIL_LABELS: Record<CountyTax['kind'] | 'stateAid', CategoryLabel> = {
  ...COUNTY_TAX_LABELS,
  stateAid: {
    name: 'State aid toward it',
    description: 'State aid that pays part of the county’s tax, so the town’s owners do not.',
  },
};

/** The state aid that each body gets. */
export const STATE_AID_LABELS: Record<'schools' | 'town', CategoryLabel> = {
  schools: {
    name: 'Aid to the schools',
    description: 'The state’s formula aid for schools, which depends on what a town can pay and its students’ needs.',
  },
  town: {
    name: 'Aid to the town',
    description: 'Aid for the town’s own budget, such as the Energy Receipts Tax.',
  },
};

/** The tax on some kinds of property, as details. */
function taxDetails(facts: TownFacts, payers: TaxPayer[]): CostDetail[] {
  const taxes = propertyTaxByPayerPerResident(facts);

  return payers.map((payer) => ({ key: payer, ...TAX_PAYER_LABELS[payer], amount: taxes[payer] }));
}

/** The state aid that goes to the schools and to the town, as details. */
function stateAidDetails(facts: TownFacts): CostDetail[] {
  const graph = buildLocalFlow(facts);
  const aidTo = (body: SpendingBody): number =>
    graph.links.find((link) => link.sourceId === sourceId('stateAid') && link.targetId === bodyId(body))?.perResident ??
    0;

  return (['schools', 'town'] as const).map((body) => ({ key: body, ...STATE_AID_LABELS[body], amount: aidTo(body) }));
}

/** The county's taxes on the town, as details. */
function countyDetails(facts: TownFacts): CostDetail[] {
  const population = facts.population.value;

  return [
    ...facts.levy.countyTaxes.map(({ kind, levy }) => ({
      key: kind,
      ...COUNTY_TAX_LABELS[kind],
      amount: levy / population,
    })),
    {
      key: 'stateAid',
      ...COUNTY_DETAIL_LABELS.stateAid,
      amount: -facts.levy.countyStateAid / population,
    },
  ];
}

/** A part's details, in no particular order, with those that are zero. Null if the budget that has them is missing. */
function allDetails(facts: TownFacts, part: CostPart): CostDetail[] | null {
  switch (part) {
    case 'homes':
      return taxDetails(facts, ['homes', 'apartments']);
    case 'businesses':
      return taxDetails(facts, ['businesses', 'otherProperty']);
    case 'stateAid':
      return stateAidDetails(facts);
    case 'other': {
      const graph = buildLocalFlow(facts);

      return OTHER_SOURCES.map((source) => ({
        key: source,
        ...SOURCE_LABELS[source],
        amount: sourcePerResident(graph, source),
      }));
    }

    case 'schools':
      return (
        facts.schools &&
        (Object.keys(SCHOOL_SPENDING_LABELS) as SchoolSpendingCategory[]).map((category) => ({
          key: category,
          ...SCHOOL_SPENDING_LABELS[category],
          amount: (schoolCategoryCost(facts, category) ?? 0) / facts.population.value,
        }))
      );
    case 'town': {
      const budget = facts.budget;

      return (
        budget &&
        (Object.keys(APPROPRIATION_LABELS) as AppropriationCategory[]).map((category) => ({
          key: category,
          ...APPROPRIATION_LABELS[category],
          amount:
            (budget.appropriations.find((line) => line.category === category)?.amount ?? 0) / facts.population.value,
        }))
      );
    }

    case 'county':
      return countyDetails(facts);
    case 'districts':
      return residentPaidDistricts(facts).map((district) => ({
        key: district.name,
        name: district.name,
        description: 'Charged only in the district, and averaged here over all of the town’s residents.',
        amount: district.levy / facts.population.value,
      }));
  }
}

/**
 * What a part of a town's bar is made of, largest first, without anything that is zero. Null if the budget that would
 * say is not collected.
 */
export function costDetails(facts: TownFacts, part: CostPart): CostDetail[] | null {
  const details = allDetails(facts, part);

  return (
    details && details.filter((detail) => detail.amount !== 0).sort((first, second) => second.amount - first.amount)
  );
}
