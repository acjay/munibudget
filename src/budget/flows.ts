/**
 * The flow of a town's own budget, per resident, for the Sankey diagram: from where the money comes
 * from, through the town's budget, to what it is spent on.
 *
 * The diagram has three columns:
 *
 * 1. Sources: property tax, split by who pays it (homes, apartments, businesses, other property), then
 *    surplus, state aid, fees, grants, payments in lieu of taxes and other revenue.
 * 2. The town's budget, as one node.
 * 3. Uses: what the budget spends on, largest first.
 *
 * Every amount is divided by the town's population, so towns of different sizes can be compared.
 *
 * ## How property tax is split by who pays it
 *
 * Every class of property in a town pays the same rate, so each class pays the same share of the
 * town's levy: the class's share of the town's taxable value. Property tax paid on homes is what the
 * town's homeowners pay directly. Tax on apartments is paid by their owners, and some of it reaches
 * tenants through their rent.
 */

import type { MunicipalBudget, TaxBaseShares } from '../data/townFacts.ts';
import { APPROPRIATION_LABELS, REVENUE_LABELS, type CategoryLabel, type LocalBody } from './labels.ts';

/** Which column of the diagram a node sits in. */
export type FlowColumn = 'source' | 'body' | 'use';

/** One node of the diagram: a source of money, a body that spends it, or a use it is spent on. */
export type FlowNode = CategoryLabel & {
  id: string;
  column: FlowColumn;

  /** The body a body or use node belongs to, which sets its color. Sources belong to no body. */
  body: LocalBody | null;
};

/** One flow of money between two nodes, in dollars per resident per year. */
export type FlowLink = {
  sourceId: string;
  targetId: string;
  perResident: number;

  /** The body the money flows into or out of, which sets the link's color. */
  body: LocalBody;
};

/** The whole diagram, and the figure its headline needs. */
export type FlowGraph = {
  nodes: FlowNode[];
  links: FlowLink[];

  /** All the money that flows through the budget, per resident. */
  totalPerResident: number;
};

/** Who pays property tax, as the diagram groups the classes of property. */
export type TaxPayer = 'homes' | 'apartments' | 'businesses' | 'otherProperty';

export const TAX_PAYER_LABELS: Record<TaxPayer, CategoryLabel> = {
  homes: {
    name: 'Tax on homes',
    description: 'Property tax on houses with one to four families, and on condominium units.',
  },
  apartments: {
    name: 'Tax on apartments',
    description: 'Property tax on buildings with five or more apartments. Some of it reaches tenants through rent.',
  },
  businesses: { name: 'Tax on businesses', description: 'Property tax on commercial and industrial property.' },
  otherProperty: { name: 'Tax on other property', description: 'Property tax on vacant land and farms.' },
};

/** The town's budget, the one body this diagram shows. */
const TOWN: LocalBody = 'town';

/** Node ids for a source, the budget and a use. */
export const sourceId = (source: string): string => `source:${source}`;

/** The id of the budget node, for asking what share of it residential property tax pays. */
export const BUDGET_ID = `body:${TOWN}`;
const spendingId = (use: string): string => `use:${use}`;

/**
 * The sources that are property tax on housing: homes and apartment buildings separately, as the town's
 * detailed diagram shows them, or together, as the main diagram does.
 */
const RESIDENTIAL_SOURCE_IDS = new Set([sourceId('homes'), sourceId('apartments'), sourceId('residential')]);

/** Whether a link carries property tax on housing, from homes or apartment buildings. */
export function isResidentialLink(link: FlowLink): boolean {
  return RESIDENTIAL_SOURCE_IDS.has(link.sourceId);
}

/** Whether a node is a source of property tax on housing. */
export function isResidentialSource(nodeId: string): boolean {
  return RESIDENTIAL_SOURCE_IDS.has(nodeId);
}

/**
 * The fraction of the money flowing into a node that is property tax on housing. For the budget, this
 * is the share of it that residential property tax pays. Zero for a node nothing flows into.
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
 * A property tax levy split by who pays it, in the diagram's order. Every class of property pays the
 * same rate, so each pays its share of the town's taxable value; the shares are scaled to add up to
 * one, as published percentages are rounded.
 */
export function propertyTaxByPayer(levy: number, shares: TaxBaseShares): [TaxPayer, number][] {
  const payerShares: [TaxPayer, number][] = [
    ['homes', shares.homes],
    ['apartments', shares.apartments],
    ['businesses', shares.businesses],
    ['otherProperty', shares.vacantLand + shares.farms],
  ];
  const totalShare = payerShares.reduce((sum, [, share]) => sum + share, 0);

  return payerShares.map(([payer, share]) => [payer, (levy * share) / totalShare]);
}

/** A category's description, with its largest lines named, so a reader can see what it holds. */
export function describeWithLines(label: CategoryLabel, lines: { label: string }[]): string {
  if (lines.length === 0) {
    return label.description;
  }

  return `${label.description} Largest lines: ${lines.map((line) => line.label).join('; ')}.`;
}

/**
 * Builds the diagram for a town's budget: its nodes in display order, top to bottom within each
 * column, and its links in dollars per resident. Takes the budget, the town's tax base shares (to
 * split its property tax by who pays it) and its population. Throws if the population is not
 * positive, as no figure per resident can be worked out.
 */
export function buildBudgetFlow(budget: MunicipalBudget, shares: TaxBaseShares, population: number): FlowGraph {
  if (population <= 0) {
    throw new Error(`A town's ${budget.year} budget cannot be divided by a population of ${population}.`);
  }

  const perResident = (amount: number): number => amount / population;
  const nodes: FlowNode[] = [];
  const links: FlowLink[] = [];

  /** Adds a source node and its flow into the budget. */
  function addSource(id: string, label: CategoryLabel, amount: number): void {
    if (amount <= 0) {
      return;
    }

    nodes.push({ id, column: 'source', body: null, ...label });
    links.push({ sourceId: id, targetId: BUDGET_ID, perResident: perResident(amount), body: TOWN });
  }

  // Property tax first, split by who pays it, then the other revenues, largest first.
  const propertyTax = budget.revenues.find((line) => line.category === 'propertyTax')?.amount ?? 0;
  for (const [payer, amount] of propertyTaxByPayer(propertyTax, shares)) {
    addSource(sourceId(payer), TAX_PAYER_LABELS[payer], amount);
  }

  for (const line of budget.revenues) {
    if (line.category !== 'propertyTax') {
      const label = REVENUE_LABELS[line.category];
      addSource(
        sourceId(line.category),
        { name: label.name, description: describeWithLines(label, line.largestLines) },
        line.amount,
      );
    }
  }

  nodes.push({
    id: BUDGET_ID,
    column: 'body',
    body: TOWN,
    name: 'Town budget',
    description: `The town’s own adopted budget for ${budget.year}.`,
  });

  // The uses, largest first, as the budget's categories already come.
  for (const line of budget.appropriations) {
    if (line.amount <= 0) {
      continue;
    }

    const label = APPROPRIATION_LABELS[line.category];
    nodes.push({
      id: spendingId(line.category),
      column: 'use',
      body: TOWN,
      name: label.name,
      description: describeWithLines(label, line.largestLines),
    });
    links.push({
      sourceId: BUDGET_ID,
      targetId: spendingId(line.category),
      perResident: perResident(line.amount),
      body: TOWN,
    });
  }

  return { nodes, links, totalPerResident: perResident(budget.total) };
}
