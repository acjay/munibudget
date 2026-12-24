/**
 * What the town spends for each resident: its budget divided by its population, drawn as a flow from
 * where the money comes from to what it pays for, with the bands of property tax on housing lit.
 */

import { useId, useState, type ReactElement } from 'react';

import { BUDGET_ID, buildBudgetFlow, residentialShareOf } from '../budget/flows.ts';
import { formatMoney, formatMoneyCompact, formatPercent } from '../budget/labels.ts';
import { FlowDiagram } from '../charts/FlowDiagram.tsx';
import type { TownFacts } from '../data/townFacts.ts';
import { NotCollected, SourceLine } from './notes.tsx';

type PerResidentProps = {
  facts: TownFacts;
};

export function PerResident({ facts }: PerResidentProps): ReactElement {
  const residentialToggleId = useId();
  const [shouldHighlightResidential, setShouldHighlightResidential] = useState(true);
  const budget = facts.budget;

  if (!budget) {
    return (
      <section>
        <h2>What {facts.place} spends for each resident</h2>
        <NotCollected what={`${facts.place}’s budget line by line, which this section divides by its residents`} />
      </section>
    );
  }

  const graph = buildBudgetFlow(budget, facts.taxBaseShares, facts.population.value);
  const propertyTax = budget.revenues.find((line) => line.category === 'propertyTax')?.amount ?? 0;

  return (
    <section>
      <h2>
        {facts.place} spends {formatMoney(graph.totalPerResident)} for each resident
      </h2>
      <p className="lede">
        That is the town’s {budget.year} budget of {formatMoneyCompact(budget.total)}, divided by its{' '}
        {facts.population.value.toLocaleString('en-US')} residents. On the left is where the money comes from; on the
        right, what it pays for. Property tax raises {formatMoney(propertyTax / facts.population.value)} of it per
        resident, and property tax on homes and apartment buildings pays{' '}
        <strong>{formatPercent(residentialShareOf(graph, BUDGET_ID))}</strong> of the whole budget. Point at a band or a
        box to follow it.
      </p>

      <div className="toggle">
        <input
          id={residentialToggleId}
          type="checkbox"
          checked={shouldHighlightResidential}
          onChange={(event) => setShouldHighlightResidential(event.target.checked)}
        />
        <label htmlFor={residentialToggleId}>Highlight property tax on homes and apartments</label>
      </div>
      <FlowDiagram
        graph={graph}
        label={`${facts.place}’s ${budget.year} budget per resident`}
        shouldHighlightResidential={shouldHighlightResidential}
      />

      <p className="note">
        The town’s property tax is split by each kind of property’s share of taxable value in {facts.taxBaseShares.year}
        , and includes the library’s levy. The schools and the county have budgets of their own, paid mostly by property
        tax too; they are not in this diagram.
      </p>
      <SourceLine
        year={budget.year}
        sources={[budget.source, facts.taxBaseShares.source, `${facts.population.source}, ${facts.population.years}`]}
      />
    </section>
  );
}
