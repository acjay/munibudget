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
 * 7. Notes on what is missing, out of date or unusual in the town's data.
 * 8. Where the figures came from.
 *
 * The chosen town is the focal town. The header's button opens the town chooser (see `TownChooser`),
 * for changing the focal town and choosing up to ten towns to compare it with. Everything underlined on the page can be tapped: it opens a drawer at the bottom
 * of the screen with what the number means, and the compared towns' values (see `MetricDrawer`).
 *
 * The focal town and the compared towns are kept in the address (`?town=metuchen&compare=edison,woodbridge`),
 * so a link opens the same view.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { z } from 'zod';

import { formatMoneyCompact, formatPercent } from './budget/labels.ts';
import { isMissingBudget, schoolDistrictsOf, specialDistrictsLevy } from './budget/townFigures.ts';
import { type SchoolBudget, type SpecialDistrictKind, type TownFacts } from './data/townFacts.ts';
import { nearestTowns } from './data/nearestTowns.ts';
import { TOWNS } from './data/towns.ts';
import {
  DEFAULT_COMPARED_TOWNS,
  MAX_COMPARED_TOWNS,
  MetricContext,
  type MetricState,
} from './metrics/metricContext.ts';
import { MetricDrawer } from './metrics/MetricDrawer.tsx';
import { MetricValue } from './metrics/MetricValue.tsx';
import type { MetricId, NumberMetricId } from './metrics/metrics.ts';
import { CostCalculator } from './sections/CostCalculator.tsx';
import { DataNotes } from './sections/DataNotes.tsx';
import { Measures } from './sections/Measures.tsx';
import { PerResident } from './sections/PerResident.tsx';
import { PropertyTax } from './sections/PropertyTax.tsx';
import { ResidentialTaxes } from './sections/ResidentialTaxes.tsx';
import { Residents } from './sections/Residents.tsx';
import { Sources } from './sections/Sources.tsx';
import { TownChooser } from './sections/TownChooser.tsx';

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

/** The keys of the towns that a town is compared with until the reader chooses others: the nearest ones. */
function defaultCompared(focal: TownFacts): string[] {
  return nearestTowns(focal, TOWNS, DEFAULT_COMPARED_TOWNS).map((town) => town.key);
}

/**
 * The towns the address names for comparison: known towns only, without the focal town, at most
 * `MAX_COMPARED_TOWNS`. With no compare parameter, the nearest towns.
 */
function comparedFromAddress(focal: TownFacts): string[] {
  const parameter = new URLSearchParams(window.location.search).get(COMPARE_PARAMETER);
  if (parameter === null) {
    return defaultCompared(focal);
  }

  const parsed = compareParameterSchema.safeParse(parameter);
  const named = parsed.success ? parsed.data : [];
  const others = TOWNS.filter((town) => town.key !== focal.key).map((town) => town.key);

  return [...new Set(named)].filter((key) => others.includes(key)).slice(0, MAX_COMPARED_TOWNS);
}

/** The town the address names, or the default town if it names none or one that is not collected. */
function townFromAddress(): TownFacts {
  const key = new URLSearchParams(window.location.search).get(TOWN_PARAMETER) ?? DEFAULT_TOWN_KEY;

  return TOWNS.find((town) => town.key === key) ?? TOWNS.find((town) => town.key === DEFAULT_TOWN_KEY) ?? TOWNS[0];
}

/** The page's address for a focal town and the towns it is compared with. */
function addressOf(focalKey: string, comparedKeys: string[]): string {
  const url = new URL(window.location.href);
  url.searchParams.set(TOWN_PARAMETER, focalKey);
  url.searchParams.set(COMPARE_PARAMETER, comparedKeys.join(','));

  return url.href;
}

/** The compared towns' keys after one of them swaps places with the focal town. */
function swapped(comparedKeys: string[], newFocalKey: string, oldFocalKey: string): string[] {
  return comparedKeys.map((key) => (key === newFocalKey ? oldFocalKey : key));
}

/** What marks each element on the page that shows the metric in the drawer: a number, a bar or a diagram's label. */
const SELECTED_METRIC_SELECTOR = '.viz-root [aria-pressed="true"]:is(.metric-value, .flow-node, .bar-row)';

/** The elements that show the metric in the drawer, from the top of the page down. The same metric can be in several places. */
function selectedMetricElements(): (HTMLElement | SVGElement)[] {
  return [...document.querySelectorAll<HTMLElement | SVGElement>(SELECTED_METRIC_SELECTOR)];
}

/** The page's sections, which are the same and in the same order for every town. */
function pageSections(): Element[] {
  return [...document.querySelectorAll('.viz-root section')];
}

/**
 * Where the number that opened the drawer is in the window, to put it back there on another town's page. Distances
 * are from the top of the window, in pixels.
 */
type MetricPosition = {
  /** The number's place among the elements that show the same metric, and its distance. */
  index: number;
  top: number;

  /** The place of the section that has the number, for a town whose page lacks it; -1 above the sections. */
  sectionIndex: number;
  sectionTop: number;
};

/**
 * The position of the element that opened the drawer, or of the first one that shows the same metric. If this page
 * has none, it is the last known position, with its section where that is now; null if there is none.
 */
function positionOfMetric(trigger: Element | null, last: MetricPosition | null): MetricPosition | null {
  const elements = selectedMetricElements();
  const sections = pageSections();
  if (elements.length === 0) {
    return last && { ...last, sectionTop: sections[last.sectionIndex]?.getBoundingClientRect().top ?? 0 };
  }

  const index = Math.max(
    elements.findIndex((element) => element === trigger),
    0,
  );
  const sectionIndex = sections.findIndex((section) => section.contains(elements[index]));

  return {
    index,
    top: elements[index].getBoundingClientRect().top,
    sectionIndex,
    sectionTop: sections[sectionIndex]?.getBoundingClientRect().top ?? 0,
  };
}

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

/** The most compared towns that the line under the town's name lists. With more, it gives their number. */
const MOST_NAMES_IN_HINT = 5;

/** Joins names into a phrase, e.g. "Edison, Highland Park and Woodbridge". */
const NAME_LIST_FORMAT = new Intl.ListFormat('en-GB', { type: 'conjunction' });

function App(): ReactElement {
  const [facts, setFacts] = useState(townFromAddress);
  const [comparedKeys, setComparedKeys] = useState(() => comparedFromAddress(townFromAddress()));
  const [selectedMetric, setSelectedMetric] = useState<MetricId | null>(null);

  // The figures that the reader opened in the drawer, each from the breakdown of the one before.
  const [openedParts, setOpenedParts] = useState<NumberMetricId[]>([]);

  const [isChooserOpen, setIsChooserOpen] = useState(false);

  // The number that opened the drawer, so that closing it can return keyboard focus there.
  const metricTriggerRef = useRef<HTMLElement | SVGElement | null>(null);

  // Where the number in the drawer was at the last switch to another town, and whether the page is yet to be scrolled
  // to put it back there.
  const metricPositionRef = useRef<MetricPosition | null>(null);
  const shouldKeepPositionRef = useRef(false);

  // Keep the address in step with the chosen towns, so the page can be linked to and reloaded.
  useEffect(() => {
    window.history.replaceState(null, '', addressOf(facts.key, comparedKeys));
    document.title = `${facts.place}: munibudget`;
  }, [facts, comparedKeys]);

  // Back and Forward move between the towns that links in the drawer led to.
  useEffect(() => {
    function handlePopState(): void {
      const town = townFromAddress();
      setFacts(town);
      setComparedKeys(comparedFromAddress(town));
    }

    window.addEventListener('popstate', handlePopState);

    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  function viewTown(key: string): void {
    const town = TOWNS.find((candidate) => candidate.key === key);
    if (!town) {
      return;
    }

    // While the comparison is the default one, it follows the focal town. Once the reader has chosen the
    // compared towns they stay, and one that becomes the focal town swaps places with the old focal town.
    const isDefaultComparison = [...comparedKeys].sort().join() === defaultCompared(facts).sort().join();
    setComparedKeys(isDefaultComparison ? defaultCompared(town) : swapped(comparedKeys, town.key, facts.key));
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

  // The new town's sections can be longer or shorter, so scroll the number that opened the drawer back to where
  // it was in the window. A microtask runs after the diagram has measured itself, which can change its height, and
  // still before the browser draws the page.
  useLayoutEffect(() => {
    const position = metricPositionRef.current;
    if (!position || !shouldKeepPositionRef.current) {
      return;
    }

    shouldKeepPositionRef.current = false;

    queueMicrotask(() => {
      const elements = selectedMetricElements();
      if (elements.length === 0) {
        const section = pageSections()[position.sectionIndex];
        const distance = section ? section.getBoundingClientRect().top - position.sectionTop : 0;
        window.scrollBy({ top: distance, behavior: 'instant' });

        return;
      }

      // The new page can have the number in fewer places. The element becomes the trigger, so that the next switch,
      // and closing the drawer, start from it.
      const element = elements[Math.min(position.index, elements.length - 1)];
      metricTriggerRef.current = element;
      window.scrollBy({ top: element.getBoundingClientRect().top - position.top, behavior: 'instant' });
    });
  }, [facts]);

  const openMetric = useCallback((id: MetricId, trigger: HTMLElement | SVGElement | null): void => {
    metricTriggerRef.current = trigger;
    setSelectedMetric(id);
    setOpenedParts([]);
  }, []);

  const closeMetric = useCallback((): void => {
    // After a switch to another town, the number that opened the drawer is gone, but the new town's page can
    // have the same number, which is marked as pressed while the drawer shows it.
    const trigger = metricTriggerRef.current?.isConnected
      ? metricTriggerRef.current
      : document.querySelector<HTMLElement>('.metric-value[aria-pressed="true"]');
    setSelectedMetric(null);
    setOpenedParts([]);
    trigger?.focus();
  }, []);

  const openPart = useCallback((id: NumberMetricId): void => setOpenedParts((opened) => [...opened, id]), []);
  const closePart = useCallback((): void => setOpenedParts((opened) => opened.slice(0, -1)), []);

  const addressOfCompared = useCallback(
    (town: TownFacts): string => addressOf(town.key, swapped(comparedKeys, town.key, facts.key)),
    [comparedKeys, facts],
  );

  // The same towns stay in the comparison, even if it is the default one, so the reader does not lose the
  // rows that they were reading.
  const visitCompared = useCallback(
    (town: TownFacts): void => {
      metricPositionRef.current = positionOfMetric(metricTriggerRef.current, metricPositionRef.current);
      shouldKeepPositionRef.current = true;
      window.history.pushState(null, '', addressOfCompared(town));
      setComparedKeys(swapped(comparedKeys, town.key, facts.key));
      setFacts(town);
    },
    [addressOfCompared, comparedKeys, facts],
  );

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
      openedParts,
      openMetric,
      closeMetric,
      openPart,
      closePart,
      addressOfCompared,
      visitCompared,
    }),
    [
      facts,
      compared,
      selectedMetric,
      openedParts,
      openMetric,
      closeMetric,
      openPart,
      closePart,
      addressOfCompared,
      visitCompared,
    ],
  );

  const hasDistricts = specialDistrictsLevy(facts) > 0;

  return (
    <MetricContext.Provider value={metricState}>
      <main className="viz-root">
        <header>
          <div className="header-row">
            <div className="header-site">
              <p className="site-name">munibudget</p>
              <a href="/about">About</a>
            </div>
            <button
              type="button"
              className="header-button"
              aria-haspopup="dialog"
              onClick={() => setIsChooserOpen(true)}
            >
              <span className="visually-hidden">Choose towns: </span>
              <strong>{facts.place}</strong>
              {compared.length > 0 && ` vs. ${compared.length} ${compared.length === 1 ? 'other' : 'others'}`}
            </button>
          </div>
          <h1>{facts.place}</h1>
          <p className="page-hint">
            Tap anything underlined to see what it means
            {compared.length > 0 &&
              ` and how ${facts.place} compares with ${
                compared.length > MOST_NAMES_IN_HINT
                  ? `${compared.length} other towns`
                  : NAME_LIST_FORMAT.format(compared.map((town) => town.place))
              }`}
            .
          </p>
          <p className="lede opening">
            {facts.place} is a <MetricValue id="municipalityType">{facts.kind}</MetricValue> in{' '}
            <MetricValue id="county" />, with <MetricValue id="population" /> residents. It covers{' '}
            <MetricValue id="landArea" />, with <MetricValue id="populationDensity" /> residents per square mile.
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
                  Enter what something would cost the town each year, such as staffing the park restrooms, to see what
                  it comes to on the average home’s bill.
                </p>
                <CostCalculator averageHomeShare={facts.typicalHome.shareOfLevy} year={facts.typicalHome.year} />
              </>
            )}
          </section>

          <DataNotes facts={facts} />
          <Sources facts={facts} />
        </div>
      </main>
      <MetricDrawer />
      {isChooserOpen && (
        <TownChooser
          towns={TOWNS}
          focal={facts}
          compared={compared}
          onView={viewTown}
          onToggleCompared={toggleCompared}
          onClearCompared={() => setComparedKeys([])}
          onClose={() => setIsChooserOpen(false)}
        />
      )}
    </MetricContext.Provider>
  );
}

export default App;
