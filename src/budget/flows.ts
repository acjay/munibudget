/**
 * The flow of a town's money, per resident, for the Sankey diagram: from where it comes from, through
 * the bodies that spend it, to what they spend it on.
 *
 * The diagram has three columns:
 *
 * 1. Sources: property tax, split by who pays it (homes, apartments, businesses, other property), then
 *    state and federal aid, grants, fees, payments in lieu of taxes, surplus and other revenue.
 * 2. Bodies: the schools, the town, the county, the library and open space.
 * 3. Uses: what each body spends its money on. The county is one node, as the town pays only its
 *    share of the county's budget, which serves the whole county.
 *
 * Every amount is divided by the town's population, so towns of different sizes can be compared.
 *
 * ## How property tax is split by who pays it
 *
 * Every class of property in a town pays the same rate, so each class pays every body the same share
 * of its levy: the class's share of the town's taxable value. Property tax paid on homes is what the
 * town's homeowners pay directly. Tax on apartments is paid by their owners, and some of it reaches
 * tenants through their rent.
 */

import type {
  LevyComponent,
  PropertyClass,
  RevenueSource,
  SchoolRevenueSource,
  SchoolSpendingFunction,
  SpendingFunction,
  TownYear,
} from '../data/types.ts';
import { totalOf } from './derive.ts';
import { LEVY_LABELS, type CategoryLabel } from './labels.ts';

/** Which column of the diagram a node sits in. */
export type FlowColumn = 'source' | 'body' | 'use';

/** One node of the diagram: a source of money, a body that spends it, or a use it is spent on. */
export type FlowNode = CategoryLabel & {
  id: string;
  column: FlowColumn;

  /** The body a body or use node belongs to, which sets its color. Sources belong to no body. */
  body: LevyComponent | null;
};

/** One flow of money between two nodes, in dollars per resident per year. */
export type FlowLink = {
  sourceId: string;
  targetId: string;
  perResident: number;

  /** The body the money flows into or out of, which sets the link's color. */
  body: LevyComponent;
};

/** The whole diagram, and the figures its headline needs. */
export type FlowGraph = {
  nodes: FlowNode[];
  links: FlowLink[];

  /** All the money that flows through the town's local governments, per resident. */
  totalPerResident: number;

  /** The property tax paid on homes, per resident. */
  homesTaxPerResident: number;

  /** The property tax paid on apartment buildings, per resident. */
  apartmentsTaxPerResident: number;
};

/** Who pays property tax, as the diagram groups the classes of property. */
type TaxPayer = 'homes' | 'apartments' | 'businesses' | 'otherProperty';

const TAX_PAYER_BY_CLASS: Record<PropertyClass, TaxPayer> = {
  homes: 'homes',
  apartments: 'apartments',
  commercial: 'businesses',
  industrial: 'businesses',
  other: 'otherProperty',
};

const TAX_PAYER_LABELS: Record<TaxPayer, CategoryLabel> = {
  homes: { name: 'Tax on homes', description: 'Property tax on houses with one to four families.' },
  apartments: {
    name: 'Tax on apartments',
    description: 'Property tax on buildings with five or more apartments. Some of it reaches tenants through rent.',
  },
  businesses: { name: 'Tax on businesses', description: 'Property tax on commercial and industrial property.' },
  otherProperty: { name: 'Tax on other property', description: 'Property tax on vacant land and farms.' },
};

/** The sources other than property tax, shared by the town's and the schools' budgets. */
type OtherSource = 'stateAid' | 'federalAid' | 'grants' | 'fees' | 'pilots' | 'surplus' | 'otherRevenue';

const OTHER_SOURCE_LABELS: Record<OtherSource, CategoryLabel> = {
  stateAid: { name: 'State aid', description: 'Formula aid from the state, to the town and to the schools.' },
  federalAid: { name: 'Federal aid', description: 'Federal aid to the schools, such as for special education.' },
  grants: { name: 'Grants', description: 'Grants to the town for specific programs.' },
  fees: { name: 'Fees and permits', description: 'Fees, permits, fines, court costs and interest.' },
  pilots: {
    name: 'Payments in lieu of taxes',
    description: 'Paid by developments with tax exemptions, instead of property tax.',
  },
  surplus: { name: 'Surplus used', description: 'Money left over from past years, spent this year.' },
  otherRevenue: { name: 'Other revenue', description: 'Tuition, shared-service payments and other revenue.' },
};

const TOWN_SOURCES: Record<Exclude<RevenueSource, 'propertyTax'>, OtherSource> = {
  surplus: 'surplus',
  localRevenues: 'fees',
  stateAid: 'stateAid',
  pilots: 'pilots',
  grants: 'grants',
  otherRevenue: 'otherRevenue',
};

const SCHOOL_SOURCES: Record<Exclude<SchoolRevenueSource, 'propertyTax'>, OtherSource> = {
  stateAid: 'stateAid',
  federalAid: 'federalAid',
  otherRevenue: 'otherRevenue',
};

/** The town's spending, grouped into fewer, broader uses so the diagram stays readable. */
type TownUse =
  | 'publicSafety'
  | 'publicWorks'
  | 'parksAndRecreation'
  | 'government'
  | 'benefits'
  | 'debtAndCapital'
  | 'grantPrograms';

const TOWN_USE_BY_FUNCTION: Record<SpendingFunction, TownUse> = {
  police: 'publicSafety',
  fireAndEms: 'publicSafety',
  publicWorks: 'publicWorks',
  parksAndRecreation: 'parksAndRecreation',
  generalGovernment: 'government',
  utilities: 'government',
  uncollectedTaxReserve: 'government',
  insurance: 'benefits',
  pensions: 'benefits',
  debtService: 'debtAndCapital',
  capital: 'debtAndCapital',
  grantFundedPrograms: 'grantPrograms',
};

const TOWN_USE_LABELS: Record<TownUse, CategoryLabel> = {
  publicSafety: { name: 'Police, fire and EMS', description: 'The police department, fire protection and EMS.' },
  publicWorks: { name: 'Public works', description: 'Streets, trash and recycling, buildings and grounds.' },
  parksAndRecreation: { name: 'Parks and recreation', description: 'Parks, fields and recreation programs.' },
  government: {
    name: 'Town government',
    description: 'Administration, finance, the clerk, legal, utilities and the reserve for uncollected taxes.',
  },
  benefits: { name: 'Town benefits', description: 'Employee health insurance, pensions and Social Security.' },
  debtAndCapital: {
    name: 'Town debt and projects',
    description: 'Payments on past borrowing, and projects paid in cash.',
  },
  grantPrograms: { name: 'Grant programs', description: 'Programs paid for by grants.' },
};

const SCHOOL_USE_LABELS: Record<SchoolSpendingFunction, CategoryLabel> = {
  classroomInstruction: { name: 'Classroom instruction', description: 'Teachers, aides and classroom supplies.' },
  specialEducation: { name: 'Special education', description: 'Special education, in district and out.' },
  studentSupport: {
    name: 'Student support',
    description: 'Counseling, health, libraries, technology and teacher training.',
  },
  operations: { name: 'School buildings', description: 'Running and maintaining the school buildings.' },
  administration: { name: 'School administration', description: 'The district and school offices.' },
  debtService: { name: 'School debt', description: 'Payments on bonds for past school projects.' },
  transportation: { name: 'Busing', description: 'Getting students to and from school.' },
  otherSchoolSpending: { name: 'Other school costs', description: 'Other school spending.' },
};

/** The uses of the bodies whose spending is not broken down here, one node each. */
const SINGLE_USE_LABELS: Record<'county' | 'library' | 'openSpace', CategoryLabel> = {
  county: { name: 'County services', description: 'The town’s share of the county budget: courts, roads, parks.' },
  library: { name: 'Library services', description: 'The public library.' },
  openSpace: { name: 'Open space', description: 'Buying and keeping up parks and open land.' },
};

/** A node id for a source, a body or a use. */
const sourceId = (source: TaxPayer | OtherSource): string => `source:${source}`;
const bodyId = (body: LevyComponent): string => `body:${body}`;
const spendingId = (body: LevyComponent, use: string): string => `use:${body}:${use}`;

/** The sources that are property tax on housing: homes, and apartment buildings. */
const RESIDENTIAL_SOURCE_IDS = new Set([sourceId('homes'), sourceId('apartments')]);

/** Whether a link carries property tax on housing, from homes or apartment buildings. */
export function isResidentialLink(link: FlowLink): boolean {
  return RESIDENTIAL_SOURCE_IDS.has(link.sourceId);
}

/** Whether a node is a source of property tax on housing. */
export function isResidentialSource(nodeId: string): boolean {
  return RESIDENTIAL_SOURCE_IDS.has(nodeId);
}

/**
 * The fraction of the money flowing into a node that is property tax on housing. For a body, this
 * is the share of its budget that residential property tax pays. Zero for a node nothing flows into.
 */
export function residentialShareOf(graph: FlowGraph, nodeId: string): number {
  const incoming = graph.links.filter((link) => link.targetId === nodeId);
  const total = incoming.reduce((sum, link) => sum + link.perResident, 0);
  if (total <= 0) {
    return 0;
  }

  return incoming.filter(isResidentialLink).reduce((sum, link) => sum + link.perResident, 0) / total;
}

/**
 * Builds the diagram for one town and year: its nodes in display order, top to bottom within each
 * column, and its links in dollars per resident. Throws if the town has no residents or no taxable
 * value, as no figure per resident or split by payer can be worked out.
 */
export function buildFlowGraph(town: TownYear): FlowGraph {
  if (town.population <= 0) {
    throw new Error(`${town.townName} ${town.year} has no population to divide its budget by.`);
  }

  const totalAssessedValue = totalOf(town.assessedValueByClass);
  if (totalAssessedValue <= 0) {
    throw new Error(`${town.townName} ${town.year} has no taxable value to split its property tax by.`);
  }

  const perResident = (amount: number): number => amount / town.population;
  const links = new Map<string, FlowLink>();

  /** Adds money to the link between two nodes, creating it if it is new. */
  function addFlow(fromId: string, toId: string, amount: number, body: LevyComponent): void {
    if (amount <= 0) {
      return;
    }

    const key = `${fromId}>${toId}`;
    const existing = links.get(key);
    if (existing) {
      existing.perResident += perResident(amount);

      return;
    }

    links.set(key, { sourceId: fromId, targetId: toId, perResident: perResident(amount), body });
  }

  /** Splits a body's property tax among the payers, by their share of taxable value. */
  function addPropertyTax(body: LevyComponent, levy: number): void {
    for (const propertyClass of town.assessedValueByClass) {
      const share = propertyClass.amount / totalAssessedValue;
      addFlow(sourceId(TAX_PAYER_BY_CLASS[propertyClass.category]), bodyId(body), levy * share, body);
    }
  }

  const levyOf = (body: LevyComponent): number => town.levies.find((levy) => levy.category === body)?.amount ?? 0;

  // Into the schools and the town: their property tax, then their other revenues.
  addPropertyTax('school', levyOf('school'));
  for (const line of town.schoolRevenues) {
    if (line.category !== 'propertyTax') {
      addFlow(sourceId(SCHOOL_SOURCES[line.category]), bodyId('school'), line.amount, 'school');
    }
  }

  addPropertyTax('municipal', levyOf('municipal'));
  for (const line of town.municipalRevenues) {
    if (line.category !== 'propertyTax') {
      addFlow(sourceId(TOWN_SOURCES[line.category]), bodyId('municipal'), line.amount, 'municipal');
    }
  }

  // The county, library and open space are paid only by property tax here, and each has one use.
  for (const body of ['county', 'library', 'openSpace'] as const) {
    addPropertyTax(body, levyOf(body));
    addFlow(bodyId(body), spendingId(body, body), levyOf(body), body);
  }

  // Out of the schools and the town, to what they spend on.
  for (const line of town.schoolSpending) {
    addFlow(bodyId('school'), spendingId('school', line.category), line.amount, 'school');
  }

  for (const line of town.municipalSpending) {
    addFlow(
      bodyId('municipal'),
      spendingId('municipal', TOWN_USE_BY_FUNCTION[line.category]),
      line.amount,
      'municipal',
    );
  }

  const nodes = orderedNodes(town);
  const linkedIds = new Set([...links.values()].flatMap((link) => [link.sourceId, link.targetId]));
  const allLinks = [...links.values()];
  const flowFrom = (fromId: string): number =>
    allLinks.filter((link) => link.sourceId === fromId).reduce((total, link) => total + link.perResident, 0);
  const totalPerResident = allLinks
    .filter((link) => link.sourceId.startsWith('source:'))
    .reduce((total, link) => total + link.perResident, 0);

  return {
    nodes: nodes.filter((node) => linkedIds.has(node.id)),
    links: allLinks,
    totalPerResident,
    homesTaxPerResident: flowFrom(sourceId('homes')),
    apartmentsTaxPerResident: flowFrom(sourceId('apartments')),
  };
}

/** Every node the diagram can have, in display order within each column. */
function orderedNodes(town: TownYear): FlowNode[] {
  const bodies: LevyComponent[] = ['school', 'municipal', 'county', 'library', 'openSpace'];
  const payers: TaxPayer[] = ['homes', 'apartments', 'businesses', 'otherProperty'];
  const otherSources: OtherSource[] = ['stateAid', 'federalAid', 'grants', 'fees', 'pilots', 'surplus', 'otherRevenue'];

  // The town's uses, largest first, as the school's spending lines already come.
  const townUseTotals = new Map<TownUse, number>();
  for (const line of town.municipalSpending) {
    const use = TOWN_USE_BY_FUNCTION[line.category];
    townUseTotals.set(use, (townUseTotals.get(use) ?? 0) + line.amount);
  }

  const townUses = [...townUseTotals.entries()].sort(([, first], [, second]) => second - first).map(([use]) => use);

  return [
    ...payers.map((payer) => ({
      id: sourceId(payer),
      column: 'source' as const,
      body: null,
      ...TAX_PAYER_LABELS[payer],
    })),
    ...otherSources.map((source) => ({
      id: sourceId(source),
      column: 'source' as const,
      body: null,
      ...OTHER_SOURCE_LABELS[source],
    })),
    ...bodies.map((body) => ({ id: bodyId(body), column: 'body' as const, body, ...LEVY_LABELS[body] })),
    ...[...town.schoolSpending]
      .sort((first, second) => second.amount - first.amount)
      .map((line) => ({
        id: spendingId('school', line.category),
        column: 'use' as const,
        body: 'school' as const,
        ...SCHOOL_USE_LABELS[line.category],
      })),
    ...townUses.map((use) => ({
      id: spendingId('municipal', use),
      column: 'use' as const,
      body: 'municipal' as const,
      ...TOWN_USE_LABELS[use],
    })),
    ...(['county', 'library', 'openSpace'] as const).map((body) => ({
      id: spendingId(body, body),
      column: 'use' as const,
      body,
      ...SINGLE_USE_LABELS[body],
    })),
  ];
}
