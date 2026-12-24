/**
 * Measures for comparing towns: the tax base per resident, which says how much a town can raise at a
 * given tax rate, and the town's net debt against the state's limit.
 */

import type { CSSProperties, ReactElement } from 'react';

import { formatMoney, formatMoneyCompact, formatPercentPrecise, formatRate } from '../budget/labels.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { NotCollected, SourceLine } from './notes.tsx';

/**
 * The most net debt a New Jersey town may carry, as a fraction of its equalized value (the Local
 * Bond Law, N.J.S.A. 40A:2-6).
 */
const MUNICIPAL_DEBT_LIMIT = 0.035;

type MeasuresProps = {
  facts: TownFacts;
};

export function Measures({ facts }: MeasuresProps): ReactElement {
  const perResident = facts.equalizedValuePerResident;
  const latest = perResident[perResident.length - 1];
  const earlier = perResident.slice(0, -1);
  const debt = facts.debt;

  return (
    <section>
      <h2>Measures for comparing towns</h2>

      <h3>Tax base per resident</h3>
      <p className="hero-label">Market value of taxable property, per resident, {latest.year}</p>
      <p className="hero">
        <MetricValue id="taxBasePerResident" />
      </p>
      <p className="lede">
        The state’s estimate of the market value of all of {facts.place}’s taxable property, divided by its residents. A
        town with more value per resident raises the same money at a lower rate, or more money at the same rate. This is
        the first figure to check when one town seems to offer more for less.
        {earlier.length > 0 &&
          ` Earlier: ${earlier.map((figure) => `${formatMoney(figure.value)} in ${figure.year}`).join(', ')}.`}
      </p>
      <SourceLine
        year={`${perResident[0].year} to ${latest.year}`}
        sources={['NJ Division of Taxation, equalized valuations', facts.population.source]}
      />

      <h3 className="subsection">Debt</h3>
      {debt ? (
        <>
          <p className="lede">
            {facts.place}’s net debt is {formatMoneyCompact(debt.netDebt)}, or <MetricValue id="debtShareOfValue" /> of
            its equalized value. State law limits a town’s net debt to {formatPercentPrecise(MUNICIPAL_DEBT_LIMIT)}.
          </p>
          <div
            className="meter"
            role="img"
            aria-label={`Net debt: ${formatRate(debt.shareOfEqualizedValue)} of equalized value, against a limit of ${formatPercentPrecise(MUNICIPAL_DEBT_LIMIT)}`}
          >
            <div
              className="meter-fill"
              style={
                { '--meter-fraction': Math.min(debt.shareOfEqualizedValue / MUNICIPAL_DEBT_LIMIT, 1) } as CSSProperties
              }
            />
          </div>
          <div className="meter-scale" aria-hidden="true">
            <span>0%</span>
            <span>Limit: {formatPercentPrecise(MUNICIPAL_DEBT_LIMIT)}</span>
          </div>
          <SourceLine year={debt.year} sources={[debt.source]} />
        </>
      ) : (
        <NotCollected what={`${facts.place}’s net debt`} />
      )}
    </section>
  );
}
