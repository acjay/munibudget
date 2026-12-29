/**
 * The flow of all the money local government spends on a town's residents, per resident, for the
 * page's main diagram: from where it comes from to the school district, the town, the county and any
 * special districts.
 *
 * The diagram has two columns, kept simple so it reads at a glance:
 *
 * 1. Sources: property tax on homes and apartments, property tax on businesses and other property,
 *    then state aid, surplus and reserves, fees, grants, payments in lieu of taxes and other revenue.
 *    A source can feed several bodies; property tax feeds all of them.
 * 2. The bodies: the school district, the town (with its library), the county, and the town's
 *    special districts that residents pay for, together, if it has any.
 *
 * What each body spends its money on is shown below the diagram, in a card for each body, rather
 * than in the diagram.
 *
 * ## What each body counts
 *
 * - The schools: the district's whole budget for the school year (operating, grants and debt), from
 *   `SchoolBudget`. A town in a district that several towns share counts its share of each source, by its
 *   share of the district's levy. A town whose older students go to a regional district counts both
 *   districts. A town whose school budget is not collected shows only its school
 *   property tax.
 * - The town: its budget, which includes the library. A town whose budget was not readable
 *   shows only its property tax.
 * - The county: only the town's share of county property tax, without the part that state aid pays in a few
 *   towns. The county's other revenue is not collected yet.
 * - The special districts: the levies of the districts that residents pay for. Leaving them out would make a town
 *   whose fire service has its own tax look cheaper than one that pays for it through its budget.
 *
 * ## Who pays the special districts' levies
 *
 * The sources do not say which kinds of property pay each district's levy, so it is estimated by the
 * district's kind:
 *
 * - Fire: every kind of property, by its share of the town's taxable value. Fire districts cover
 *   nearly all of Woodbridge's and Piscataway's taxable value.
 * - Water, and any district whose name does not say what it is for: the same as fire.
 * - Garbage: homes. Edison's garbage district taxes 62% of the town's taxable value, which is close to
 *   homes' share of it (63%).
 *
 * Improvement districts are not in this diagram: they cover business areas and appear to be paid for by
 * businesses, not residents (see `residentPaidDistricts`).
 *
 * The bodies cover different years (a school year, and the town's and county's calendar years), which
 * the page says beside the diagram.
 */

import type { SchoolBudget, TaxBaseShares, TownFacts } from '../data/townFacts.ts';
import { propertyTaxByPayer, sourceId, type FlowGraph, type FlowLink, type FlowNode, type TaxPayer } from './flows.ts';
import { formatPercent, REVENUE_LABELS, type CategoryLabel, type LocalBody } from './labels.ts';
import { residentPaidDistricts, schoolDistrictsOf, townShareOf, type ResidentPaidDistrict } from './townFigures.ts';

/** The bodies the main diagram shows, top to bottom. The library is part of the town's budget. */
export type SpendingBody = Exclude<LocalBody, 'library'>;

export const SPENDING_BODIES: SpendingBody[] = ['schools', 'town', 'county', 'districts'];

/** The sources the main diagram shows: property tax in two groups, then the other revenues. */
export type FlowSource =
  'residential' | 'nonResidential' | 'stateAid' | 'surplus' | 'localRevenues' | 'grants' | 'pilots' | 'otherRevenue';

/** Every source the main diagram can show, in no particular order. */
export const FLOW_SOURCES: FlowSource[] = [
  'residential',
  'nonResidential',
  'stateAid',
  'surplus',
  'localRevenues',
  'grants',
  'pilots',
  'otherRevenue',
];

type Source = FlowSource;

/** The property tax sources, which come first, in this order. */
const PROPERTY_TAX_SOURCES: Source[] = ['residential', 'nonResidential'];

/** Which of the two property tax sources each kind of property pays into. */
const SOURCE_OF_PAYER: Record<TaxPayer, Source> = {
  homes: 'residential',
  apartments: 'residential',
  businesses: 'nonResidential',
  otherProperty: 'nonResidential',
};

export const SOURCE_LABELS: Record<Source, CategoryLabel> = {
  residential: {
    name: 'Tax on homes and apartments',
    description:
      'Property tax on houses, condominiums, and apartment buildings. Apartment owners pay theirs, and some of it reaches tenants through rent.',
  },
  nonResidential: {
    name: 'Tax on businesses and land',
    description: 'Property tax on commercial and industrial property, vacant land, and farms.',
  },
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

export const BODY_NAMES: Record<SpendingBody, string> = {
  schools: 'Schools',
  town: 'Town',
  county: 'County',
  districts: 'Districts',
};

/** The shares of a levy that only homes pay. */
const PAID_BY_HOMES = { homes: 1, apartments: 0, businesses: 0, vacantLand: 0, farms: 0 };

/** The estimated share of a special district's levy that each kind of property pays (see the module's comment). */
function districtPayerShares(kind: ResidentPaidDistrict['kind'], townShares: TaxBaseShares): TaxBaseShares {
  switch (kind) {
    case 'fire':
    case 'water':
    case 'other':
      return townShares;
    case 'garbage':
      return { ...townShares, ...PAID_BY_HOMES };
  }
}

/** What the schools' node counts of one district's budget, in a sentence. */
function districtDescription(place: string, { district, schoolYear, townShare }: SchoolBudget): string {
  const budget = `${district}’s budget for the ${schoolYear} school year`;

  return townShare
    ? `${place}’s ${formatPercent(townShare.value)} share of ${budget}, which it shares with other towns.`
    : `${budget}.`;
}

/** What the schools' node counts, in a sentence for each district. */
function schoolsDescription(facts: TownFacts): string {
  const schools = facts.schools;
  if (!schools) {
    return `The town’s ${facts.levy.year} school property tax. The school budget is not collected yet.`;
  }

  return schoolDistrictsOf(facts)
    .map((district) => districtDescription(facts.place, district))
    .join(' ');
}

/** The id of a body's node. */
export const bodyId = (body: SpendingBody): string => `body:${body}`;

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
  const schools = facts.schools;
  const budget = facts.budget;

  // Each body's money in, by source.
  const sourcesByBody = new Map<SpendingBody, Map<Source, number>>();

  /** Adds money from a source into a body. */
  function addIncome(body: SpendingBody, source: Source, amount: number): void {
    const sources = sourcesByBody.get(body) ?? new Map<Source, number>();
    sources.set(source, (sources.get(source) ?? 0) + amount);
    sourcesByBody.set(body, sources);
  }

  /** Adds a body's property tax, split between the two property tax sources by who pays it. */
  function addPropertyTax(body: SpendingBody, levy: number, payerShares = facts.taxBaseShares): void {
    for (const [payer, amount] of propertyTaxByPayer(levy, payerShares)) {
      addIncome(body, SOURCE_OF_PAYER[payer], amount);
    }
  }

  if (schools) {
    for (const district of schoolDistrictsOf(facts)) {
      const share = townShareOf(district);
      addPropertyTax('schools', district.revenues.propertyTax * share);
      addIncome('schools', 'stateAid', district.revenues.stateAid * share);
      addIncome('schools', 'surplus', district.revenues.reserves * share);
      addIncome('schools', 'otherRevenue', district.revenues.other * share);
    }
  } else {
    addPropertyTax('schools', facts.levy.schools);
  }

  if (budget) {
    for (const line of budget.revenues) {
      if (line.category === 'propertyTax') {
        addPropertyTax('town', line.amount);
      } else {
        addIncome('town', line.category, line.amount);
      }
    }
  } else {
    addPropertyTax('town', facts.levy.town + facts.levy.library);
  }

  addPropertyTax('county', facts.levy.county);

  const districts = residentPaidDistricts(facts);
  for (const district of districts) {
    addPropertyTax('districts', district.levy, districtPayerShares(district.kind, facts.taxBaseShares));
  }

  // The sources: property tax first, then the others, largest first.
  const sourceTotals = new Map<Source, number>();
  for (const sources of sourcesByBody.values()) {
    for (const [source, amount] of sources) {
      sourceTotals.set(source, (sourceTotals.get(source) ?? 0) + amount);
    }
  }

  const orderedSources = [...sourceTotals.entries()]
    .filter(([, amount]) => amount > 0)
    .sort(([firstSource, firstAmount], [secondSource, secondAmount]) => {
      const firstRank = PROPERTY_TAX_SOURCES.indexOf(firstSource);
      const secondRank = PROPERTY_TAX_SOURCES.indexOf(secondSource);
      if (firstRank >= 0 || secondRank >= 0) {
        const unranked = PROPERTY_TAX_SOURCES.length;

        return (firstRank < 0 ? unranked : firstRank) - (secondRank < 0 ? unranked : secondRank);
      }

      return secondAmount - firstAmount;
    })
    .map(([source]) => source);

  const nodes: FlowNode[] = orderedSources.map((source) => ({
    id: sourceId(source),
    column: 'source',
    body: null,
    ...SOURCE_LABELS[source],
  }));
  const links: FlowLink[] = [];

  const bodyDescriptions: Record<SpendingBody, string> = {
    schools: schoolsDescription(facts),
    town: budget
      ? `The town’s ${budget.introducedNote ? 'introduced' : 'adopted'} budget for ${budget.year}, including the library.`
      : `The town’s ${facts.levy.year} property tax, with its library’s. Its other revenue is not collected yet.`,
    county: `${facts.place}’s share of ${facts.county} County’s property tax in ${facts.levy.year}. The county’s other revenue is not counted.`,
    districts: `Special districts’ levies in ${facts.levy.year}: ${districts.map((district) => district.name).join(', ')}.`,
  };

  for (const body of SPENDING_BODIES) {
    if (body === 'districts' && districts.length === 0) {
      continue;
    }

    nodes.push({ id: bodyId(body), column: 'body', body, name: BODY_NAMES[body], description: bodyDescriptions[body] });

    const sources = sourcesByBody.get(body) ?? new Map<Source, number>();
    for (const source of orderedSources) {
      const amount = sources.get(source) ?? 0;
      if (amount > 0) {
        links.push({ sourceId: sourceId(source), targetId: bodyId(body), perResident: perResident(amount), body });
      }
    }
  }

  const totalPerResident = links.reduce((sum, link) => sum + link.perResident, 0);

  return { nodes, links, totalPerResident };
}

/**
 * A town's property tax per resident, split by the kind of property that pays it, across the same bodies as the main
 * diagram.
 */
export function propertyTaxByPayerPerResident(facts: TownFacts): Record<TaxPayer, number> {
  const graph = buildLocalFlow(facts);
  const totals: Record<TaxPayer, number> = { homes: 0, apartments: 0, businesses: 0, otherProperty: 0 };

  /** Adds a tax, in dollars per resident, to the kinds of property that pay it. */
  function addTax(amount: number, shares: TaxBaseShares): void {
    for (const [payer, part] of propertyTaxByPayer(amount, shares)) {
      totals[payer] += part;
    }
  }

  const propertyTaxIds = new Set(PROPERTY_TAX_SOURCES.map(sourceId));
  const generalTax = graph.links
    .filter((link) => propertyTaxIds.has(link.sourceId) && link.targetId !== bodyId('districts'))
    .reduce((sum, link) => sum + link.perResident, 0);
  addTax(generalTax, facts.taxBaseShares);

  // Each kind of special district is paid for by its own kinds of property.
  for (const district of residentPaidDistricts(facts)) {
    addTax(district.levy / facts.population.value, districtPayerShares(district.kind, facts.taxBaseShares));
  }

  return totals;
}

/** The money per resident flowing into one body of the main diagram. */
export function bodyPerResident(graph: FlowGraph, body: SpendingBody): number {
  return graph.links.filter((link) => link.targetId === bodyId(body)).reduce((sum, link) => sum + link.perResident, 0);
}

/** The money per resident from property tax, of both kinds, across all bodies. */
export function propertyTaxPerResident(graph: FlowGraph): number {
  const propertyTaxIds = new Set(PROPERTY_TAX_SOURCES.map(sourceId));

  return graph.links
    .filter((link) => propertyTaxIds.has(link.sourceId))
    .reduce((sum, link) => sum + link.perResident, 0);
}

/** The money from one source per resident, across all bodies. */
export function sourcePerResident(graph: FlowGraph, source: FlowSource): number {
  return graph.links
    .filter((link) => link.sourceId === sourceId(source))
    .reduce((sum, link) => sum + link.perResident, 0);
}
