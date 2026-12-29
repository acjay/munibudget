/**
 * The arithmetic behind the overview page: what the services on a town's tax bill cost each resident, split by who
 * pays and by which body spends it, and why homes in one town pay more or less than in another.
 *
 * `costPerResident` gives a town's figures, from the same flow as the diagram on the numbers page (see
 * `localFlow.ts`, whose comment says what each body counts). `averageCost` averages several towns', and
 * `explainGap` compares two of them.
 *
 * ## How a gap is explained
 *
 * In every town, what homes and apartments pay is what the bodies spend, less what everyone else pays. So the
 * difference between two towns in what homes pay is exactly the sum of the differences in each body's spending and in
 * each of the other sources, with the sources' signs reversed. The steps say what differs, not why it does.
 */

import type { TownFacts } from '../data/townFacts.ts';
import { sourceId } from './flows.ts';
import { bodyPerResident, buildLocalFlow, SPENDING_BODIES, type SpendingBody } from './localFlow.ts';
import { isMissingBudget } from './townFigures.ts';

/** Who pays for local services, in the groups that the overview page shows. */
export const PAYERS = ['homes', 'businesses', 'stateAid', 'other'] as const;

export type Payer = (typeof PAYERS)[number];

/** What a town's local services cost each resident in a year, in dollars: the same total split in two ways. */
export type CostPerResident = {
  total: number;
  byPayer: Record<Payer, number>;
  byBody: Record<SpendingBody, number>;
};

/** Works out a town's `CostPerResident`. For a town with a missing budget, the total is a minimum. */
export function costPerResident(facts: TownFacts): CostPerResident {
  const graph = buildLocalFlow(facts);
  const amountFrom = (id: string): number =>
    graph.links.filter((link) => link.sourceId === id).reduce((sum, link) => sum + link.perResident, 0);

  const homes = amountFrom(sourceId('residential'));
  const businesses = amountFrom(sourceId('nonResidential'));
  const stateAid = amountFrom(sourceId('stateAid'));

  return {
    total: graph.totalPerResident,
    byPayer: { homes, businesses, stateAid, other: graph.totalPerResident - homes - businesses - stateAid },
    byBody: {
      schools: bodyPerResident(graph, 'schools'),
      town: bodyPerResident(graph, 'town'),
      county: bodyPerResident(graph, 'county'),
      districts: bodyPerResident(graph, 'districts'),
    },
  };
}

/** The mean of several towns' costs, in which each town counts the same whatever its size. Throws if given none. */
export function averageCost(costs: CostPerResident[]): CostPerResident {
  if (costs.length === 0) {
    throw new Error('There are no towns to average.');
  }

  const mean = (amountOf: (cost: CostPerResident) => number): number =>
    costs.reduce((sum, cost) => sum + amountOf(cost), 0) / costs.length;

  return {
    total: mean((cost) => cost.total),
    byPayer: {
      homes: mean((cost) => cost.byPayer.homes),
      businesses: mean((cost) => cost.byPayer.businesses),
      stateAid: mean((cost) => cost.byPayer.stateAid),
      other: mean((cost) => cost.byPayer.other),
    },
    byBody: {
      schools: mean((cost) => cost.byBody.schools),
      town: mean((cost) => cost.byBody.town),
      county: mean((cost) => cost.byBody.county),
      districts: mean((cost) => cost.byBody.districts),
    },
  };
}

/** Whether a town's figures are complete enough to explain a gap: both its school and its town budget are collected. */
export function canExplainGap(facts: TownFacts): boolean {
  return !isMissingBudget(facts);
}

/** What one step of a gap's explanation is about: another payer, or a body's spending. */
export type GapFactor = Exclude<Payer, 'homes'> | SpendingBody;

/** One step in explaining a gap, in dollars per resident. */
export type GapStep = {
  factor: GapFactor;

  /** The factor's amounts in the focal town and in the one it is compared with. */
  focalAmount: number;
  otherAmount: number;

  /** What the difference adds to what homes pay in the focal town; negative if it takes some off. */
  effect: number;
};

/** The difference between two towns in what homes and apartments pay for each resident, and its steps. */
export type Gap = {
  /** What homes pay in the focal town, less what they pay in the other. The steps' effects add up to it. */
  homes: number;

  /** What services cost in the focal town, less what they cost in the other. */
  total: number;

  /** The steps, largest effect first, without a factor that neither town has. */
  steps: GapStep[];
};

/** Explains why homes in the focal town pay more or less than in the other (see the module's comment). */
export function explainGap(focal: CostPerResident, other: CostPerResident): Gap {
  const payerSteps: GapStep[] = PAYERS.filter((payer) => payer !== 'homes').map((payer) => ({
    factor: payer,
    focalAmount: focal.byPayer[payer],
    otherAmount: other.byPayer[payer],
    effect: other.byPayer[payer] - focal.byPayer[payer],
  }));
  const bodySteps: GapStep[] = SPENDING_BODIES.map((body) => ({
    factor: body,
    focalAmount: focal.byBody[body],
    otherAmount: other.byBody[body],
    effect: focal.byBody[body] - other.byBody[body],
  }));

  return {
    homes: focal.byPayer.homes - other.byPayer.homes,
    total: focal.total - other.total,
    steps: [...payerSteps, ...bodySteps]
      .filter((step) => step.focalAmount !== 0 || step.otherAmount !== 0)
      .sort((first, second) => Math.abs(second.effect) - Math.abs(first.effect)),
  };
}
