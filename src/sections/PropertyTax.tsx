/**
 * Where the property tax goes: the town's whole levy per resident, split among the schools, the town,
 * the county and the library, with the average home's bill and the tax rate on market value.
 */

import type { ReactElement } from 'react';

import { formatMoney, formatMoneyCompact, LEVY_BODY_LABELS, LEVY_BODY_ORDER } from '../budget/labels.ts';
import { distinctSources } from '../budget/townFigures.ts';
import { SegmentedBar } from '../charts/SegmentedBar.tsx';
import type { SourcedFigure, TownFacts } from '../data/townFacts.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { SourceLine } from './notes.tsx';

type PropertyTaxProps = {
  facts: TownFacts;
};

export function PropertyTax({ facts }: PropertyTaxProps): ReactElement {
  const levy = facts.levy;
  const home = facts.typicalHome;
  const population = facts.population.value;
  const districtsTotal = levy.districts.reduce((total, district) => total + district.levy, 0);
  const homeFigures = [home.averageBill, home.averageAssessment, home.averageSalePrice, home.effectiveRate].filter(
    (figure): figure is SourcedFigure => figure !== null,
  );

  return (
    <section>
      <h2>Where the property tax goes</h2>
      <p className="hero-label">All property tax, per resident, {levy.year}</p>
      <p className="hero">
        <MetricValue id="levyPerResident" />
      </p>
      <p className="lede">
        Property owners get one tax bill, but most of it is not for the town: <MetricValue id="levyShare:schools" />{' '}
        goes to the schools and <MetricValue id="levyShare:county" /> to the county. The town’s own budget gets{' '}
        <MetricValue id="levyShareTownAndLibrary" />, with its library.
      </p>
      <SegmentedBar
        label={`Where ${facts.place}’s property tax goes, per resident, ${levy.year}`}
        parts={LEVY_BODY_ORDER.map((body) => ({
          key: body,
          amount: levy[body] / population,
          ...LEVY_BODY_LABELS[body],
        }))}
        formatAmount={formatMoney}
      />
      {levy.districts.length > 0 && (
        <p className="note">
          Parts of the town also pay levies for special districts, which are not shown above:{' '}
          {levy.districts.map((district) => district.name).join(', ')}, {formatMoneyCompact(districtsTotal)} in all.
        </p>
      )}

      <div className="stat-row">
        <div>
          <p className="share-label">Average tax bill on a home, {home.year}</p>
          <p className="share-value">
            <MetricValue id="averageHomeBill" />
          </p>
        </div>
        {home.averageSalePrice && (
          <div>
            <p className="share-label">Average sale price</p>
            <p className="share-value">
              <MetricValue id="averageSalePrice" />
            </p>
          </div>
        )}
        <div>
          <p className="share-label">Tax rate on market value</p>
          <p className="share-value">
            <MetricValue id="effectiveTaxRate" />
          </p>
        </div>
      </div>
      <p className="note">
        The tax rate on market value is the one to compare between towns. Towns assess property at different fractions
        of its market value, so their printed rates do not compare.
      </p>
      <SourceLine year={levy.year} sources={[levy.source]} />
      <SourceLine year={home.year} sources={distinctSources(homeFigures)} />
    </section>
  );
}
