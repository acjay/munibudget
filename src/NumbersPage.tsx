/**
 * The numbers page for a town: every figure the site has for it, for a reader who wants the detail behind the
 * overview page or already knows what to look for. In order:
 *
 * 1. The opening: the town's type, county, population, land area and density, then the combined budget of
 *    its schools, its town government and its share of the county and any special districts, and
 *    each of them.
 * 2. What they all spend for each resident: a flow from where the money comes from to the schools,
 *    the town, the county and any special districts that residents pay for, with a card for each that opens to show what it spends on.
 * 3. Residential property taxes: the shares paid on homes and on apartment buildings, next to where
 *    residents live.
 * 4. Where the property tax goes: the schools, the town, the county and the library.
 * 5. Measures for comparing towns: tax base per resident, and debt.
 * 6. What a new cost would come to on the average home's bill.
 * 7. Notes on what is missing, out of date or unusual in the town's data.
 * 8. Where the figures came from.
 */

import type { ReactElement } from 'react';

import { formatMoneyCompact, formatPercent } from './budget/labels.ts';
import { isMissingBudget, schoolDistrictsOf, specialDistrictsLevy } from './budget/townFigures.ts';
import { type SchoolBudget, type SpecialDistrictKind, type TownFacts } from './data/townFacts.ts';
import { MetricValue } from './metrics/MetricValue.tsx';
import { NAME_LIST_FORMAT } from './nameList.ts';
import { CostCalculator } from './sections/CostCalculator.tsx';
import { DataNotes } from './sections/DataNotes.tsx';
import { Measures } from './sections/Measures.tsx';
import { PerResident } from './sections/PerResident.tsx';
import { PropertyTax } from './sections/PropertyTax.tsx';
import { ResidentialTaxes } from './sections/ResidentialTaxes.tsx';
import { Residents } from './sections/Residents.tsx';
import { Sources } from './sections/Sources.tsx';

/** What each kind of special district's tax is for, as the opening says it. */
const DISTRICT_TAX_PHRASES: Record<SpecialDistrictKind, { one: string; several: string }> = {
  fire: { one: 'a fire district tax', several: 'fire district taxes' },
  garbage: { one: 'a garbage district tax', several: 'garbage district taxes' },
  water: { one: 'a water district tax', several: 'water district taxes' },
  other: { one: 'a special district tax', several: 'special district taxes' },
  improvement: { one: 'a business improvement district tax', several: 'business improvement district taxes' },
};

/** A town's special district taxes by kind, e.g. "fire district taxes". */
function districtPhrase(facts: TownFacts): string {
  const kinds = [...new Set(facts.levy.districts.map((district) => district.kind))];

  const phrases = kinds.map((kind) => {
    const count = facts.levy.districts.filter((district) => district.kind === kind).length;

    return count === 1 ? DISTRICT_TAX_PHRASES[kind].one : DISTRICT_TAX_PHRASES[kind].several;
  });

  return NAME_LIST_FORMAT.format(phrases);
}

/** What the opening counts of a school district's budget, e.g. "Metuchen’s share (30%) of the budget of …". */
function countedBudgetPhrase(place: string, { district, townShare }: SchoolBudget): string {
  return townShare
    ? `${place}’s share (${formatPercent(townShare.value)}) of the budget of ${district}, which it shares with other towns`
    : `the budget of ${district}`;
}

/** What the opening says a town's schools cost: its districts' budgets, the town's share of them, or its school tax. */
function SchoolsOpening({ facts }: { facts: TownFacts }): ReactElement {
  const schools = facts.schools;
  if (!schools) {
    return (
      <>
        {formatMoneyCompact(facts.levy.schools)} in property tax for {facts.levy.year}; the whole school budget is not
        collected yet
      </>
    );
  }

  return (
    <>
      <MetricValue id="schoolBudgetTotal" />,{' '}
      {schools.townShare || facts.regionalSchools
        ? `${NAME_LIST_FORMAT.format(schoolDistrictsOf(facts).map((district) => countedBudgetPhrase(facts.place, district)))}, for `
        : 'the school district’s budget for '}
      {schools.schoolYear}
      {schools.lastGrade === null &&
        '. The district runs no schools, and pays other districts to teach the town’s students'}
    </>
  );
}

/**
 * What the opening's total adds up, up to its amount, e.g. "The full budgets of its schools and town government, plus
 * its property tax for the county, come to". It names the bodies whose whole budgets count apart from those
 * for which only property tax does, because the total is not all of the funding that every body receives.
 */
function scopeOfTotal(facts: TownFacts): string {
  const budgets = [facts.schools && 'schools', facts.budget && 'town government'].filter((body) => body !== null);
  const taxes = [
    !facts.schools && 'schools',
    !facts.budget && 'town government',
    'county',
    specialDistrictsLevy(facts) > 0 && 'special districts',
  ].filter((body) => body !== false);
  const tax = `property tax for the ${NAME_LIST_FORMAT.format(taxes)}`;
  if (budgets.length === 0) {
    return `Its ${tax} comes to`;
  }

  // A district that several towns share counts only the town's part of its budget.
  const isWholeBudget = schoolDistrictsOf(facts).every((district) => district.townShare === null);

  return `The ${isWholeBudget ? 'full ' : ''}${budgets.length > 1 ? 'budgets' : 'budget'} of its ${NAME_LIST_FORMAT.format(budgets)}, plus its ${tax}, ${budgets.length > 1 ? 'come' : 'comes'} to`;
}

type NumbersPageProps = {
  facts: TownFacts;
};

export function NumbersPage({ facts }: NumbersPageProps): ReactElement {
  const hasDistricts = specialDistrictsLevy(facts) > 0;

  return (
    <>
      <p className="lede opening">
        {facts.place} is a <MetricValue id="municipalityType">{facts.kind}</MetricValue> in <MetricValue id="county" />,
        with <MetricValue id="population" /> residents. It covers <MetricValue id="landArea" />, with{' '}
        <MetricValue id="populationDensity" /> residents per square mile.
      </p>
      <p className="lede opening">
        {scopeOfTotal(facts)} {isMissingBudget(facts) ? 'at least ' : ''}
        <strong>
          <MetricValue id="combinedBudgetTotal" />
        </strong>{' '}
        a year:
      </p>
      <ul className="lede opening opening-budgets">
        <li>
          <strong>Schools:</strong> <SchoolsOpening facts={facts} />
        </li>
        <li>
          <strong>Town:</strong>{' '}
          {facts.budget ? (
            <>
              <MetricValue id="townBudgetTotal" />, the town’s budget for {facts.budget.year}
              {facts.budget.introducedNote && ', as introduced rather than as adopted'}
            </>
          ) : (
            `${formatMoneyCompact(facts.levy.town + facts.levy.library)} in property tax for ${facts.levy.year}; the town’s whole budget is not collected yet`
          )}
        </li>
        <li>
          <strong>County:</strong> <MetricValue id="countyLevyTotal" />, {facts.place}’s share of {facts.county}{' '}
          County’s property tax in {facts.levy.year}
          {facts.levy.countyStateAid > 0 && ', after state aid that pays part of it'}, not the county’s whole budget
        </li>
        {hasDistricts && (
          <li>
            <strong>Special districts:</strong> <MetricValue id="specialDistrictsTotal" />, {districtPhrase(facts)} in{' '}
            {facts.levy.year}
          </li>
        )}
      </ul>
      <p className="lede opening">Here is what all of that looks like from the perspective of a single resident.</p>
      <PerResident facts={facts} />
      <ResidentialTaxes facts={facts} />
      <PropertyTax facts={facts} />
      <Measures facts={facts} />
      <Residents facts={facts} />

      <section>
        <h2>What would it cost me?</h2>
        {facts.typicalHome.shareOfLevy === null ? (
          <p className="note">
            {facts.typicalHome.note} So this page cannot work out what a new cost would come to on one.
          </p>
        ) : (
          <>
            <p className="lede">
              Enter what something would cost the town each year, such as staffing the park restrooms, to see what it
              comes to on the average home’s bill.
            </p>
            <CostCalculator averageHomeShare={facts.typicalHome.shareOfLevy} year={facts.typicalHome.year} />
          </>
        )}
      </section>

      <DataNotes facts={facts} />
      <Sources facts={facts} />
    </>
  );
}
