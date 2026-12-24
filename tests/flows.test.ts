/** Tests for the flow diagram's figures, on the mock Metuchen data. */

import { describe, expect, it } from 'vitest';

import { residentialValueShare, totalOf } from '../src/budget/derive.ts';
import { buildFlowGraph, residentialShareOf } from '../src/budget/flows.ts';
import { MOCK_METUCHEN } from '../src/data/mock/metuchen.ts';

const graph = buildFlowGraph(MOCK_METUCHEN);

/** The money per resident flowing into, and out of, a node. */
function flowsAt(nodeId: string): { into: number; outOf: number } {
  return {
    into: graph.links.filter((link) => link.targetId === nodeId).reduce((total, link) => total + link.perResident, 0),
    outOf: graph.links.filter((link) => link.sourceId === nodeId).reduce((total, link) => total + link.perResident, 0),
  };
}

describe('buildFlowGraph', () => {
  it('spends all that each body takes in', () => {
    for (const node of graph.nodes.filter((candidate) => candidate.column === 'body')) {
      const { into, outOf } = flowsAt(node.id);

      expect(outOf, node.id).toBeCloseTo(into);
    }
  });

  it('divides every budget by the population', () => {
    const allRevenue =
      totalOf(MOCK_METUCHEN.municipalRevenues) +
      totalOf(MOCK_METUCHEN.schoolRevenues) +
      totalOf(MOCK_METUCHEN.levies.filter((levy) => !['school', 'municipal'].includes(levy.category)));

    expect(graph.totalPerResident).toBeCloseTo(allRevenue / MOCK_METUCHEN.population);
  });

  it('splits property tax by each kind of property’s share of taxable value', () => {
    const homesShare = MOCK_METUCHEN.assessedValueByClass[0].amount / totalOf(MOCK_METUCHEN.assessedValueByClass);

    expect(graph.homesTaxPerResident).toBeCloseTo(
      (totalOf(MOCK_METUCHEN.levies) * homesShare) / MOCK_METUCHEN.population,
    );
  });

  it('links only nodes that exist, and shows every node it links', () => {
    const nodeIds = new Set(graph.nodes.map((node) => node.id));

    for (const link of graph.links) {
      expect(nodeIds.has(link.sourceId), link.sourceId).toBe(true);
      expect(nodeIds.has(link.targetId), link.targetId).toBe(true);
    }
  });

  it('refuses a town with no residents', () => {
    expect(() => buildFlowGraph({ ...MOCK_METUCHEN, population: 0 })).toThrow(/no population/);
  });

  it('gives each body funded only by property tax the residential share of taxable value', () => {
    expect(residentialShareOf(graph, 'body:county')).toBeCloseTo(residentialValueShare(MOCK_METUCHEN));
  });

  it('gives the town the residential share of its levy, over its whole budget', () => {
    const municipalLevy = MOCK_METUCHEN.levies.find((levy) => levy.category === 'municipal')?.amount ?? 0;

    expect(residentialShareOf(graph, 'body:municipal')).toBeCloseTo(
      (municipalLevy * residentialValueShare(MOCK_METUCHEN)) / totalOf(MOCK_METUCHEN.municipalRevenues),
    );
  });

  it('counts tax on homes and apartments, and nothing else, as residential', () => {
    const shareOfValue = residentialValueShare(MOCK_METUCHEN);
    const residentialPerResident = graph.homesTaxPerResident + graph.apartmentsTaxPerResident;

    expect(residentialPerResident).toBeCloseTo(
      (totalOf(MOCK_METUCHEN.levies) * shareOfValue) / MOCK_METUCHEN.population,
    );
  });
});
