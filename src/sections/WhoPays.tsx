/**
 * Who pays the property tax: the shares of the town's taxable value held by homes, apartment
 * buildings, businesses and vacant land. Every class is taxed at the same rate, so these are also
 * the shares of every property tax levy that each class pays.
 */

import type { ReactElement } from 'react';

import { formatPercentPrecise } from '../budget/labels.ts';
import { residentialShareOfTaxBase } from '../budget/townFigures.ts';
import { SegmentedBar } from '../charts/SegmentedBar.tsx';
import type { ChartPart } from '../charts/types.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { SourceLine } from './notes.tsx';

type WhoPaysProps = {
  facts: TownFacts;
};

/** The town's tax base as chart parts, each amount a fraction of the whole; classes holding none are left out. */
function taxBaseParts(facts: TownFacts): ChartPart[] {
  const shares = facts.taxBaseShares;
  const parts: ChartPart[] = [
    {
      key: 'homes',
      name: 'Homes',
      amount: shares.homes,
      description: 'Houses with one to four families (property class 2).',
    },
    {
      key: 'apartments',
      name: 'Apartments',
      amount: shares.apartments,
      description: 'Buildings with five or more apartments (class 4C).',
    },
    {
      key: 'businesses',
      name: 'Businesses',
      amount: shares.businesses,
      description: 'Stores, offices, factories and warehouses (classes 4A and 4B).',
    },
    { key: 'vacantLand', name: 'Vacant land', amount: shares.vacantLand, description: 'Vacant land (class 1).' },
    { key: 'farms', name: 'Farms', amount: shares.farms, description: 'Farmland (classes 3A and 3B).' },
  ];

  return parts.filter((part) => part.amount > 0);
}

export function WhoPays({ facts }: WhoPaysProps): ReactElement {
  const shares = facts.taxBaseShares;

  return (
    <section>
      <h2>Who pays the property tax</h2>
      <p className="lede">
        Every kind of property pays the same rate, so each pays in proportion to its value. Homes and apartment
        buildings hold <strong>{formatPercentPrecise(residentialShareOfTaxBase(facts))}</strong> of {facts.townName}’s
        taxable value, so they pay that share of every levy: the schools’, the town’s and the county’s. Businesses hold{' '}
        {formatPercentPrecise(shares.businesses)}. A town with more businesses spreads the same costs over more
        property.
      </p>
      <SegmentedBar
        label={`Shares of taxable value, by kind of property, ${shares.year}`}
        parts={taxBaseParts(facts)}
        formatAmount={formatPercentPrecise}
      />
      <SourceLine year={shares.year} sources={[shares.source]} />
    </section>
  );
}
