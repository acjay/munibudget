/**
 * The town's own budget: its total, what that comes to per resident, and how much of it property
 * tax raises, with the part paid by property tax on housing. What the budget spends on, and where
 * its other revenue comes from, are marked as not collected yet.
 */

import type { ReactElement } from 'react';

import { formatMoney, formatMoneyCompact, formatPercent, formatPercentPrecise } from '../budget/labels.ts';
import { residentialShareOfTaxBase, residentialShareOfTownBudget } from '../budget/townFigures.ts';
import { SegmentedBar } from '../charts/SegmentedBar.tsx';
import type { TownFacts } from '../data/townFacts.ts';
import { NotCollected, SourceLine } from './notes.tsx';

type TownBudgetProps = {
  facts: TownFacts;
};

export function TownBudget({ facts }: TownBudgetProps): ReactElement {
  const budget = facts.municipalBudget;
  const otherRevenue = budget.total - budget.raisedByTaxes;

  return (
    <section>
      <h2>The town’s own budget</h2>
      <p className="hero-label">Adopted budget, {budget.year}</p>
      <p className="hero">{formatMoneyCompact(budget.total)}</p>
      <p className="lede">
        That is {formatMoney(budget.total / facts.population.value)} per resident. Property tax raises{' '}
        {formatPercentPrecise(budget.raisedByTaxes / budget.total)} of it; the rest comes from money left from past
        years, state aid, fees, grants and other revenue. Property tax on homes and apartment buildings pays about{' '}
        <strong>{formatPercent(residentialShareOfTownBudget(facts))}</strong> of the budget.
      </p>

      <SegmentedBar
        label={`Where the town’s ${budget.year} budget comes from`}
        parts={[
          {
            key: 'propertyTax',
            name: 'Property tax',
            amount: budget.raisedByTaxes,
            description: 'The town’s property tax levy, including the library’s.',
          },
          {
            key: 'otherRevenue',
            name: 'Everything else',
            amount: otherRevenue,
            description: 'Surplus, state aid, fees, grants and other revenue, not yet broken down.',
          },
        ]}
        formatAmount={formatMoneyCompact}
      />
      <p className="note">
        The share paid by housing applies {facts.taxBaseShares.year}’s shares of taxable value (
        {formatPercentPrecise(residentialShareOfTaxBase(facts))} housing) to the {budget.year} budget. The town’s levy
        here includes the library’s.
      </p>

      <NotCollected what="what the budget spends on, by department, and where its other revenue comes from" />
      <SourceLine year={budget.year} sources={[budget.source]} />
    </section>
  );
}
