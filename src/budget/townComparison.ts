/**
 * The arithmetic behind the overview page: what the services on a town's tax bill cost each resident, split by who
 * pays and by which body spends it.
 *
 * `costPerResident` gives a town's figures, from the same flow as the diagram on the numbers page (see
 * `localFlow.ts`, whose comment says what each body counts).
 */

import type { TownFacts } from '../data/townFacts.ts';
import { sourceId } from './flows.ts';
import { bodyPerResident, buildLocalFlow, type SpendingBody } from './localFlow.ts';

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
