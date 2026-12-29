/**
 * Residential property taxes: of the property tax paid on housing, the shares paid on homes and on
 * apartment buildings, next to the shares of residents who live in each, and what each comes to per
 * resident.
 *
 * Homes are buildings with one to four units, taxed as class 2; apartments are buildings with five or
 * more, taxed as class 4C. The Census counts residents by the same split of building sizes, with two
 * differences the section notes: condominium units are taxed as homes wherever they are, and renters
 * pay their landlord's tax through their rent.
 */

import type { ReactElement } from 'react';

import { formatPercent, formatPercentPrecise } from '../budget/labels.ts';
import { residentialShareOfTaxBase, residentialTaxFigures } from '../budget/townFigures.ts';
import { SegmentedBar } from '../charts/SegmentedBar.tsx';
import type { TownFacts } from '../data/townFacts.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { SourceLine } from './notes.tsx';

type ResidentialTaxesProps = {
  facts: TownFacts;
};

/** A count of people, e.g. "13,504 residents". */
function formatResidents(count: number): string {
  return `${Math.round(count).toLocaleString('en-US')} residents`;
}

export function ResidentialTaxes({ facts }: ResidentialTaxesProps): ReactElement {
  const figures = residentialTaxFigures(facts);
  const residents = facts.residents;
  const condominiums = facts.condominiums;

  return (
    <section>
      <h2>Residential property taxes</h2>
      <p className="lede">
        Homes and apartment buildings hold{' '}
        <MetricValue id="housingShareOfTaxBase">{formatPercentPrecise(residentialShareOfTaxBase(facts))}</MetricValue>{' '}
        of {facts.place}’s taxable value, so they pay that share of all its property tax: the schools’, the town’s, and
        the county’s. In {facts.levy.year}, that was <MetricValue id="residentialTaxTotal" />.
      </p>
      <p className="lede">
        Of the taxes collected from housing,{' '}
        <strong>
          <MetricValue id="homesShareOfHousingTax" />
        </strong>{' '}
        come from homes and{' '}
        <strong>
          <MetricValue id="apartmentsShareOfHousingTax" />
        </strong>{' '}
        from apartment buildings. By comparison,{' '}
        <strong>
          <MetricValue id="homesShareOfResidents" />
        </strong>{' '}
        of residents live in homes and{' '}
        <strong>
          <MetricValue id="apartmentsShareOfResidents" />
        </strong>{' '}
        live in apartment buildings.
      </p>

      <div className="compare-bars">
        <div>
          <h3>Property tax on housing</h3>
          <SegmentedBar
            label={`Property tax on housing, ${facts.levy.year}: homes and apartment buildings`}
            parts={[
              {
                key: 'homes',
                name: 'Homes',
                amount: figures.homesShareOfTax,
                description: 'Houses with one to four units, and condominium units (class 2).',
              },
              {
                key: 'apartments',
                name: 'Apartment buildings',
                amount: figures.apartmentsShareOfTax,
                description: 'Buildings with five or more apartments (class 4C).',
              },
            ]}
            formatAmount={formatPercentPrecise}
          />
        </div>
        <div>
          <h3>Residents</h3>
          <SegmentedBar
            label={`Residents of homes and apartment buildings, ${residents.years}`}
            parts={[
              {
                key: 'homes',
                name: 'In homes',
                amount: residents.inHomes.estimate,
                description: `Buildings with one to four units. Margin of error: ±${Math.round(residents.inHomes.marginOfError).toLocaleString('en-US')}.`,
              },
              {
                key: 'apartments',
                name: 'In apartment buildings',
                amount: residents.inApartments.estimate,
                description: `Buildings with five or more units. Margin of error: ±${Math.round(residents.inApartments.marginOfError).toLocaleString('en-US')}.`,
              },
            ]}
            formatAmount={formatResidents}
          />
        </div>
      </div>

      <div className="stat-row">
        <div>
          <p className="share-label">Property tax on homes, per resident of a home</p>
          <p className="share-value">
            <MetricValue id="homesTaxPerResident" />
          </p>
        </div>
        <div>
          <p className="share-label">Property tax on apartment buildings, per resident of one</p>
          <p className="share-value">
            <MetricValue id="apartmentsTaxPerResident" />
          </p>
        </div>
      </div>

      <ul className="note-list">
        <li>
          Apartment owners pay the tax on their buildings, and some of it reaches tenants through their rent. Some homes
          are rented too.
        </li>
        <li>
          Condominium units are taxed as homes, but the Census counts the residents of a building with five or more
          units as living in an apartment building.{' '}
          {condominiums && (
            <>
              In {facts.place}, <MetricValue id="condominiumsInLargeComplexes" /> condominium units are in complexes of
              five or more units, holding {formatPercent(condominiums.shareOfHomesValueInLargeComplexes)} of homes’
              taxable value.{' '}
            </>
          )}
          Some condominium residents may be counted as living in apartments, which would make apartment residents look
          as if they pay less than they do.
        </li>
        <li>
          The residents are Census estimates, with margins of error: {formatResidents(residents.inApartments.estimate)}{' '}
          live in apartment buildings, give or take{' '}
          {Math.round(residents.inApartments.marginOfError).toLocaleString('en-US')}.
          {residents.inOtherHousing.estimate + residents.inGroupQuarters.estimate > 0 &&
            ` Another ${formatResidents(residents.inOtherHousing.estimate + residents.inGroupQuarters.estimate)} live in mobile homes or group quarters, such as dormitories, and are left out.`}
        </li>
      </ul>
      <SourceLine
        year={`${facts.levy.year} levy, ${facts.taxBaseShares.year} tax list, Census ${residents.years}`}
        sources={[
          ...facts.levy.sources,
          ...facts.taxBaseShares.sources,
          ...residents.sources,
          ...(condominiums?.sources ?? []),
        ]}
      />
    </section>
  );
}
