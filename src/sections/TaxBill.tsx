/**
 * The average home's tax bill: the bill itself, the home's assessed value and sale price, and the
 * tax rate both on assessed value and on market value. The split of the bill among the schools, the
 * town, the county and the library is marked as not collected yet.
 */

import type { ReactElement } from 'react';

import { formatMoney, formatPercentPrecise, formatRate } from '../budget/labels.ts';
import { distinctSources } from '../budget/townFigures.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { NotCollected, SourceLine } from './notes.tsx';

type TaxBillProps = {
  facts: TownFacts;
};

export function TaxBill({ facts }: TaxBillProps): ReactElement {
  const home = facts.typicalHome;
  const ratio = facts.equalizationRatio.find((figure) => figure.year === home.year);

  return (
    <section>
      <h2>The average home’s tax bill</h2>
      <p className="hero-label">Average property tax bill on a home, {home.year}</p>
      <p className="hero">{formatMoney(home.averageBill.value)}</p>

      <div className="stat-row">
        <div>
          <p className="share-label">Average assessed value</p>
          <p className="share-value">{formatMoney(home.averageAssessment.value)}</p>
        </div>
        <div>
          <p className="share-label">Average sale price</p>
          <p className="share-value">{formatMoney(home.averageSalePrice.value)}</p>
        </div>
        <div>
          <p className="share-label">Tax rate on assessed value</p>
          <p className="share-value">${home.taxRatePer100.value} per $100</p>
        </div>
        <div>
          <p className="share-label">Tax rate on market value</p>
          <p className="share-value">{formatRate(home.effectiveRate.value)}</p>
        </div>
      </div>

      <p className="lede">
        {facts.townName} assesses property well below its market value
        {ratio ? ` (at ${formatPercentPrecise(ratio.value)} of it in ${ratio.year})` : ''}, so its tax rate looks higher
        than it is. Measured against market value, the state puts the rate at {formatRate(home.effectiveRate.value)}:
        that is the figure to compare with other towns.
      </p>

      <NotCollected what="how this bill splits among the schools, the town, the county and the library" />
      <SourceLine
        year={home.year}
        sources={distinctSources([
          home.averageBill,
          home.averageAssessment,
          home.averageSalePrice,
          home.taxRatePer100,
          home.effectiveRate,
        ])}
      />
    </section>
  );
}
