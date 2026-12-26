/**
 * The page for one town's finances, with a header for choosing the town and those it is compared with. It is built to be
 * relatable: it leads with the town's budget seen from a single resident, then shows the rest. In
 * order:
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
 * 7. Where the figures came from, and what is missing.
 *
 * The chosen town is the focal town. The header's two buttons open the town chooser (see `TownChooser`):
 * one to change the focal town, the other to choose up to five towns to compare it with. Everything underlined on the page can be tapped: it opens a drawer at the bottom
 * of the screen with what the number means, and the compared towns' values (see `MetricDrawer`).
 *
 * The focal town and the compared towns are kept in the address (`?town=metuchen&compare=edison,woodbridge`),
 * so a link opens the same view.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { z } from 'zod';

import { formatMoneyCompact } from './budget/labels.ts';
import { specialDistrictsLevy } from './budget/townFigures.ts';
import { parseTowns, type SpecialDistrictKind, type TownFacts } from './data/townFacts.ts';
import townsJson from './data/towns.json';
import { MAX_COMPARED_TOWNS, MetricContext, type MetricState } from './metrics/metricContext.ts';
import { MetricDrawer } from './metrics/MetricDrawer.tsx';
import { MetricValue } from './metrics/MetricValue.tsx';
import type { MetricId } from './metrics/metrics.ts';
import { CostCalculator } from './sections/CostCalculator.tsx';
import { Measures } from './sections/Measures.tsx';
import { PerResident } from './sections/PerResident.tsx';
import { PropertyTax } from './sections/PropertyTax.tsx';
import { ResidentialTaxes } from './sections/ResidentialTaxes.tsx';
import { Sources } from './sections/Sources.tsx';
import { TownChooser, type ChooserPurpose } from './sections/TownChooser.tsx';

/** Every town collected so far, checked when the page loads, sorted by name. */
const TOWNS = parseTowns(townsJson);

/** The town the page opens on when the address names none. */
const DEFAULT_TOWN_KEY = 'metuchen';

/** The query parameter that names the chosen town. */
const TOWN_PARAMETER = 'town';

/** The query parameter that names the compared towns, separated by commas. */
const COMPARE_PARAMETER = 'compare';

/** The compare parameter, read as a list of town keys. */
const compareParameterSchema = z
  .string()
  .transform((value) => value.split(',').filter((key) => key.length > 0))
  .pipe(z.array(z.string()));

/**
 * The towns the address names for comparison: known towns only, without the focal town, at most
 * `MAX_COMPARED_TOWNS`. With no compare parameter, every other town, up to that limit.
 */
function comparedFromAddress(focal: TownFacts): string[] {
  const parameter = new URLSearchParams(window.location.search).get(COMPARE_PARAMETER);
  const others = TOWNS.filter((town) => town.key !== focal.key).map((town) => town.key);
  if (parameter === null) {
    return others.slice(0, MAX_COMPARED_TOWNS);
  }

  const parsed = compareParameterSchema.safeParse(parameter);
  const named = parsed.success ? parsed.data : [];

  return [...new Set(named)].filter((key) => others.includes(key)).slice(0, MAX_COMPARED_TOWNS);
}

/** The town the address names, or the default town if it names none or one that is not collected. */
function townFromAddress(): TownFacts {
  const key = new URLSearchParams(window.location.search).get(TOWN_PARAMETER) ?? DEFAULT_TOWN_KEY;

  return TOWNS.find((town) => town.key === key) ?? TOWNS.find((town) => town.key === DEFAULT_TOWN_KEY) ?? TOWNS[0];
}

/** What each kind of special district's tax is for, as the opening says it. */
const DISTRICT_TAX_PHRASES: Record<SpecialDistrictKind, string> = {
  fire: 'fire district taxes',
  garbage: 'a garbage district tax',
  improvement: 'a business improvement district tax',
};

/** A town's special district taxes by kind, e.g. "fire district taxes". */
function districtPhrase(facts: TownFacts): string {
  const kinds = [...new Set(facts.levy.districts.map((district) => district.kind))];

  return kinds.map((kind) => DISTRICT_TAX_PHRASES[kind]).join(' and ');
}

/** Joins names into a phrase, e.g. "Edison, Highland Park and Woodbridge". */
const NAME_LIST_FORMAT = new Intl.ListFormat('en-GB', { type: 'conjunction' });

function App(): ReactElement {
  const [facts, setFacts] = useState(townFromAddress);
  const [comparedKeys, setComparedKeys] = useState(() => comparedFromAddress(townFromAddress()));
  const [selectedMetric, setSelectedMetric] = useState<MetricId | null>(null);

  // What the town chooser is open for, or null while it is closed.
  const [chooserPurpose, setChooserPurpose] = useState<ChooserPurpose | null>(null);

  // The number that opened the drawer, so that closing it can return keyboard focus there.
  const metricTriggerRef = useRef<HTMLElement | SVGElement | null>(null);

  // Keep the address in step with the chosen towns, so the page can be linked to and reloaded.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set(TOWN_PARAMETER, facts.key);
    url.searchParams.set(COMPARE_PARAMETER, comparedKeys.join(','));
    window.history.replaceState(null, '', url);
    document.title = `${facts.place}: munibudget`;
  }, [facts, comparedKeys]);

  function viewTown(key: string): void {
    const town = TOWNS.find((candidate) => candidate.key === key);
    if (!town) {
      return;
    }

    // A compared town that becomes the focal one swaps places with the old focal town.
    setComparedKeys((current) => current.map((comparedKey) => (comparedKey === town.key ? facts.key : comparedKey)));
    setFacts(town);
  }

  function toggleCompared(key: string): void {
    setComparedKeys((current) => {
      if (current.includes(key)) {
        return current.filter((comparedKey) => comparedKey !== key);
      }

      return current.length < MAX_COMPARED_TOWNS ? [...current, key] : current;
    });
  }

  const openMetric = useCallback((id: MetricId, trigger: HTMLElement | SVGElement | null): void => {
    metricTriggerRef.current = trigger;
    setSelectedMetric(id);
  }, []);

  const closeMetric = useCallback((): void => {
    setSelectedMetric(null);
    metricTriggerRef.current?.focus();
  }, []);

  const compared = useMemo(
    () =>
      comparedKeys
        .map((key) => TOWNS.find((town) => town.key === key))
        .filter((town): town is TownFacts => town !== undefined),
    [comparedKeys],
  );

  const metricState = useMemo<MetricState>(
    () => ({
      focal: facts,
      compared,
      selected: selectedMetric,
      openMetric,
      closeMetric,
    }),
    [facts, compared, selectedMetric, openMetric, closeMetric],
  );

  const hasDistricts = specialDistrictsLevy(facts) > 0;

  return (
    <MetricContext.Provider value={metricState}>
      <main className="viz-root">
        <header>
          <div className="header-row">
            <p className="site-name">munibudget</p>
            <div className="header-buttons">
              <button
                type="button"
                className="header-button is-town"
                aria-haspopup="dialog"
                aria-label={`${facts.place}: change town`}
                onClick={() => setChooserPurpose('view')}
              >
                {facts.place}
              </button>
              <button
                type="button"
                className="header-button"
                aria-haspopup="dialog"
                onClick={() => setChooserPurpose('compare')}
              >
                Compare{comparedKeys.length > 0 && ` (${comparedKeys.length})`}
              </button>
            </div>
          </div>
          <h1>{facts.place}</h1>
          <p className="page-hint">
            Tap anything underlined to see what it means
            {compared.length > 0 &&
              ` and how ${facts.place} compares with ${NAME_LIST_FORMAT.format(compared.map((town) => town.place))}`}
            .
          </p>
          <p className="lede opening">
            {facts.place} is a <MetricValue id="municipalityType">{facts.kind}</MetricValue> in{' '}
            <MetricValue id="county" />, with <MetricValue id="population" /> residents. It covers{' '}
            <MetricValue id="landArea" />, with <MetricValue id="populationDensity" /> residents per square mile.
          </p>
          <p className="lede opening">
            {hasDistricts
              ? 'Together, its schools, town government, special districts and share of the county cost '
              : 'Together, its schools, town government and share of the county cost '}
            {facts.budget ? '' : 'at least '}
            <strong>
              <MetricValue id="combinedBudgetTotal" />
            </strong>{' '}
            a year:
          </p>
          <ul className="lede opening opening-budgets">
            <li>
              <strong>Schools:</strong> <MetricValue id="schoolBudgetTotal" />, the school district’s budget for{' '}
              {facts.schools.schoolYear}
            </li>
            <li>
              <strong>Town:</strong>{' '}
              {facts.budget ? (
                <>
                  <MetricValue id="townBudgetTotal" />, the town’s budget for {facts.budget.year}
                </>
              ) : (
                `${formatMoneyCompact(facts.levy.town + facts.levy.library)} in property tax for ${facts.levy.year}; the town’s whole budget is not collected yet`
              )}
            </li>
            <li>
              <strong>County:</strong> <MetricValue id="countyLevyTotal" />, {facts.place}’s share of {facts.county}{' '}
              County’s property tax in {facts.levy.year}
            </li>
            {hasDistricts && (
              <li>
                <strong>Special districts:</strong> <MetricValue id="specialDistrictsTotal" />, {districtPhrase(facts)}{' '}
                in {facts.levy.year}
              </li>
            )}
          </ul>
          <p className="lede opening">Here is what all of that looks like from the perspective of a single resident.</p>
        </header>

        {/* Each town's sections start fresh, so a switch shows nothing left over from the last town. */}
        <div key={facts.key}>
          <PerResident facts={facts} />
          <ResidentialTaxes facts={facts} />
          <PropertyTax facts={facts} />
          <Measures facts={facts} />

          <section>
            <h2>What would it cost me?</h2>
            <p className="lede">
              Enter what something would cost the town each year, such as staffing the park restrooms, to see what it
              comes to on the average home’s bill.
            </p>
            <CostCalculator averageHomeShare={facts.typicalHome.shareOfLevy} year={facts.typicalHome.year} />
          </section>

          <Sources facts={facts} />
        </div>
      </main>
      <MetricDrawer />
      {chooserPurpose && (
        <TownChooser
          purpose={chooserPurpose}
          towns={TOWNS}
          focal={facts}
          compared={compared}
          onView={viewTown}
          onToggleCompared={toggleCompared}
          onClearCompared={() => setComparedKeys([])}
          onClose={() => setChooserPurpose(null)}
        />
      )}
    </MetricContext.Provider>
  );
}

export default App;
