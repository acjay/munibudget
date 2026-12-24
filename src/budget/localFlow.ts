/**
 * The flow of all the money local government spends on a town's residents, per resident, for the
 * page's main diagram: from where it comes from, through the school district, the town and the county,
 * to what each spends it on.
 *
 * The diagram has three columns:
 *
 * 1. Sources: property tax, split by who pays it (homes, apartments, businesses, other property), then
 *    state aid, surplus and reserves, fees, grants, payments in lieu of taxes and other revenue. A source
 *    can feed several bodies; property tax feeds all three.
 * 2. The bodies: the school district, the town (with its library) and the county.
 * 3. What each body spends on, grouped so the column stays readable: nine groups for the schools, seven
 *    for the town, and one box for the county.
 *
 * ## What each body counts
 *
 * - The schools: the district's whole budget for the school year (operating, grants and debt), from
 *   `SchoolBudget`.
 * - The town: its adopted budget, which includes the library. A town whose budget was not readable
 *   shows only its property tax, going to one box marked as not broken down yet.
 * - The county: only the town's share of county property tax. The county's other revenue, and what it
 *   spends on, are not collected yet.
 *
 * The three cover different years (a school year, and the town's and county's calendar years), which
 * the page says beside the diagram.
 */

import type { AppropriationCategory, SchoolSpendingCategory, TownFacts } from '../data/townFacts.ts';
import {
  propertyTaxByPayer,
  sourceId,
  TAX_PAYER_LABELS,
  type FlowGraph,
  type FlowLink,
  type FlowNode,
} from './flows.ts';
import {
  APPROPRIATION_LABELS,
  formatMoney,
  REVENUE_LABELS,
  SCHOOL_SPENDING_LABELS,
  type CategoryLabel,
  type LevyBody,
} from './labels.ts';

/** The bodies the main diagram shows, top to bottom. The library is part of the town's budget. */
export type SpendingBody = Exclude<LevyBody, 'library'>;

const SPENDING_BODIES: SpendingBody[] = ['schools', 'town', 'county'];

/** A group of spending categories that the diagram shows as one box. */
type UseGroup<Category extends string> = { key: string; name: string; categories: Category[] };

const SCHOOL_USE_GROUPS: UseGroup<SchoolSpendingCategory>[] = [
  { key: 'instruction', name: 'Classroom instruction', categories: ['instruction'] },
  { key: 'specialEducation', name: 'Special education', categories: ['specialEducation'] },
  { key: 'benefits', name: 'Employee benefits', categories: ['benefits'] },
  { key: 'studentSupport', name: 'Student support', categories: ['studentSupport'] },
  { key: 'administration', name: 'Administration and other', categories: ['administration', 'other'] },
  { key: 'buildings', name: 'Buildings', categories: ['buildings'] },
  { key: 'transportation', name: 'Buses', categories: ['transportation'] },
  { key: 'debtAndCapital', name: 'Debt and building projects', categories: ['debtService', 'capital'] },
  { key: 'grantPrograms', name: 'Grant programs', categories: ['grantPrograms'] },
];

const TOWN_USE_GROUPS: UseGroup<AppropriationCategory>[] = [
  { key: 'publicSafety', name: 'Police, fire and EMS', categories: ['police', 'fireAndEms'] },
  { key: 'publicWorks', name: 'Public works and utilities', categories: ['publicWorks', 'utilities'] },
  { key: 'parksAndLibrary', name: 'Parks, recreation and library', categories: ['parksAndRecreation', 'library'] },
  { key: 'benefits', name: 'Benefits and insurance', categories: ['insurance', 'pensions'] },
  { key: 'debtAndCapital', name: 'Debt and projects', categories: ['debtService', 'capital'] },
  {
    key: 'administration',
    name: 'Administration and other',
    categories: ['generalGovernment', 'uncollectedTaxReserve', 'other'],
  },
  { key: 'grantPrograms', name: 'Grant programs', categories: ['grantFundedPrograms'] },
];

/** The sources other than property tax, as the main diagram names them across all three bodies. */
type OtherSource = 'stateAid' | 'surplus' | 'localRevenues' | 'grants' | 'pilots' | 'otherRevenue';

const OTHER_SOURCE_LABELS: Record<OtherSource, CategoryLabel> = {
  stateAid: {
    name: 'State aid',
    description:
      'Formula aid from the state: for the schools, school funding aid; for the town, aid such as the Energy Receipts Tax.',
  },
  surplus: {
    name: 'Surplus and reserves',
    description: 'Money left over from past years, and reserves set aside earlier, spent this year.',
  },
  localRevenues: REVENUE_LABELS.localRevenues,
  grants: REVENUE_LABELS.grants,
  pilots: REVENUE_LABELS.pilots,
  otherRevenue: {
    name: 'Other revenue',
    description:
      'For the schools: state and federal grants, fees, and state aid for debt payments. For the town: other revenue, such as payments from other agencies.',
  },
};

/** The id of a body's node. */
export const bodyId = (body: SpendingBody): string => `body:${body}`;

/** The id of one of a body's uses. */
const spendingId = (body: SpendingBody, use: string): string => `use:${body}:${use}`;

/** One box of spending, with the categories it groups and their amounts, before it is divided per resident. */
type Use = { key: string; name: string; parts: { name: string; description: string; amount: number }[] };

/** Category totals gathered into the diagram's groups, largest group first, leaving out empty ones. */
function groupUses<Category extends string>(
  totals: { category: Category; amount: number }[],
  groups: UseGroup<Category>[],
  labels: Record<Category, CategoryLabel>,
): Use[] {
  return groups
    .map((group) => ({
      key: group.key,
      name: group.name,
      parts: totals
        .filter((total) => group.categories.includes(total.category) && total.amount > 0)
        .map((total) => ({ ...labels[total.category], amount: total.amount })),
    }))
    .filter((use) => use.parts.length > 0)
    .sort((first, second) => total(second.parts) - total(first.parts));
}

/** The sum of some amounts. */
function total(parts: { amount: number }[]): number {
  return parts.reduce((sum, part) => sum + part.amount, 0);
}

/**
 * Builds the main diagram for a town: its nodes in display order, top to bottom within each column, and
 * its links in dollars per resident. Takes the town's facts. Throws if the population is not positive.
 */
export function buildLocalFlow(facts: TownFacts): FlowGraph {
  const population = facts.population.value;
  if (population <= 0) {
    throw new Error(`${facts.place}'s budgets cannot be divided by a population of ${population}.`);
  }

  const perResident = (amount: number): number => amount / population;
  const shares = facts.taxBaseShares;
  const schools = facts.schools;
  const budget = facts.budget;

  // Each body's money in, by source, and its uses.
  const sourcesByBody = new Map<SpendingBody, Map<string, number>>();
  const usesByBody = new Map<SpendingBody, Use[]>();

  /** Adds money from a source into a body. */
  function addIncome(body: SpendingBody, source: string, amount: number): void {
    const sources = sourcesByBody.get(body) ?? new Map<string, number>();
    sources.set(source, (sources.get(source) ?? 0) + amount);
    sourcesByBody.set(body, sources);
  }

  /** Adds a body's property tax, split by who pays it. */
  function addPropertyTax(body: SpendingBody, levy: number): void {
    for (const [payer, amount] of propertyTaxByPayer(levy, shares)) {
      addIncome(body, payer, amount);
    }
  }

  addPropertyTax('schools', schools.revenues.propertyTax);
  addIncome('schools', 'stateAid', schools.revenues.stateAid);
  addIncome('schools', 'surplus', schools.revenues.reserves);
  addIncome('schools', 'otherRevenue', schools.revenues.other);
  usesByBody.set('schools', groupUses(schools.spending, SCHOOL_USE_GROUPS, SCHOOL_SPENDING_LABELS));

  if (budget) {
    for (const line of budget.revenues) {
      if (line.category === 'propertyTax') {
        addPropertyTax('town', line.amount);
      } else {
        addIncome('town', line.category, line.amount);
      }
    }
    usesByBody.set('town', groupUses(budget.appropriations, TOWN_USE_GROUPS, APPROPRIATION_LABELS));
  } else {
    const levy = facts.levy.town + facts.levy.library;
    addPropertyTax('town', levy);
    usesByBody.set('town', [
      {
        key: 'notBrokenDown',
        name: 'Not broken down yet',
        parts: [
          {
            name: 'Property tax only',
            description: 'The town’s budget line by line is not collected yet, so its spending cannot be shown.',
            amount: levy,
          },
        ],
      },
    ]);
  }

  addPropertyTax('county', facts.levy.county);
  usesByBody.set('county', [
    {
      key: 'county',
      name: `${facts.county} County`,
      parts: [
        {
          name: 'Share of county tax',
          description:
            'What the county spends this on (roads, parks, courts, social services and more) is not collected yet.',
          amount: facts.levy.county,
        },
      ],
    },
  ]);

  // The sources: property tax by payer first, then the others, largest first.
  const sourceTotals = new Map<string, number>();
  for (const sources of sourcesByBody.values()) {
    for (const [source, amount] of sources) {
      sourceTotals.set(source, (sourceTotals.get(source) ?? 0) + amount);
    }
  }

  const payerOrder = Object.keys(TAX_PAYER_LABELS);
  const orderedSources = [...sourceTotals.entries()]
    .filter(([, amount]) => amount > 0)
    .sort(([firstSource, firstAmount], [secondSource, secondAmount]) => {
      const firstPayer = payerOrder.indexOf(firstSource);
      const secondPayer = payerOrder.indexOf(secondSource);
      if (firstPayer >= 0 || secondPayer >= 0) {
        return (firstPayer < 0 ? payerOrder.length : firstPayer) - (secondPayer < 0 ? payerOrder.length : secondPayer);
      }

      return secondAmount - firstAmount;
    });

  const nodes: FlowNode[] = orderedSources.map(([source]) => ({
    id: sourceId(source),
    column: 'source',
    body: null,
    ...(TAX_PAYER_LABELS[source as keyof typeof TAX_PAYER_LABELS] ?? OTHER_SOURCE_LABELS[source as OtherSource]),
  }));
  const links: FlowLink[] = [];

  for (const body of SPENDING_BODIES) {
    const sources = sourcesByBody.get(body) ?? new Map<string, number>();
    for (const [source] of orderedSources) {
      const amount = sources.get(source) ?? 0;
      if (amount > 0) {
        links.push({ sourceId: sourceId(source), targetId: bodyId(body), perResident: perResident(amount), body });
      }
    }
  }

  const bodyDescriptions: Record<SpendingBody, string> = {
    schools: `${schools.district}’s budget for the ${schools.schoolYear} school year.`,
    town: budget
      ? `The town’s adopted budget for ${budget.year}, including the library.`
      : `The town’s ${facts.levy.year} property tax, with its library’s. Its other revenue is not collected yet.`,
    county: `${facts.place}’s share of ${facts.county} County’s property tax in ${facts.levy.year}. The county’s other revenue is not counted.`,
  };
  const bodyNames: Record<SpendingBody, string> = { schools: 'Schools', town: 'Town', county: 'County' };
  for (const body of SPENDING_BODIES) {
    nodes.push({ id: bodyId(body), column: 'body', body, name: bodyNames[body], description: bodyDescriptions[body] });
  }

  for (const body of SPENDING_BODIES) {
    for (const use of usesByBody.get(body) ?? []) {
      const amount = total(use.parts);
      nodes.push({
        id: spendingId(body, use.key),
        column: 'use',
        body,
        name: use.name,
        description:
          use.parts.length > 1
            ? use.parts.map((part) => `${part.name}: ${formatMoney(perResident(part.amount))}`).join('. ') + '.'
            : use.parts[0].description,
      });
      links.push({
        sourceId: bodyId(body),
        targetId: spendingId(body, use.key),
        perResident: perResident(amount),
        body,
      });
    }
  }

  const totalPerResident = links
    .filter((link) => link.targetId.startsWith('body:'))
    .reduce((sum, link) => sum + link.perResident, 0);

  return { nodes, links, totalPerResident };
}

/** The money per resident flowing into one body of the main diagram. */
export function bodyPerResident(graph: FlowGraph, body: SpendingBody): number {
  return graph.links.filter((link) => link.targetId === bodyId(body)).reduce((sum, link) => sum + link.perResident, 0);
}
