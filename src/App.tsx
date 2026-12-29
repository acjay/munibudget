/**
 * The site for one town's finances: a header for choosing the town and those it is compared with, and two pages about
 * the chosen town, each with its own tab:
 *
 * - The overview (see `OverviewPage`), which the site opens on. It starts from the property tax bill, for a reader who
 *   is new to the subject.
 * - The numbers (see `NumbersPage`), with every figure the site has for the town.
 *
 * The chosen town is the focal town. The header's button opens the town chooser (see `TownChooser`),
 * for changing the focal town and choosing up to ten towns to compare it with. Everything underlined on the page can be tapped: it opens a drawer at the bottom
 * of the screen with what the number means, and the compared towns' values (see `MetricDrawer`).
 *
 * The focal town, the compared towns and the page are kept in the address
 * (`?town=metuchen&compare=edison,woodbridge&view=numbers`), so a link opens the same view.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
} from 'react';
import { z } from 'zod';

import type { TownFacts } from './data/townFacts.ts';
import { nearestTowns } from './data/nearestTowns.ts';
import { TOWNS } from './data/towns.ts';
import {
  DEFAULT_COMPARED_TOWNS,
  MAX_COMPARED_TOWNS,
  MetricContext,
  type MetricState,
} from './metrics/metricContext.ts';
import { MetricDrawer } from './metrics/MetricDrawer.tsx';
import type { MetricId, NumberMetricId } from './metrics/metrics.ts';
import { isModifiedClick } from './isModifiedClick.ts';
import { NAME_LIST_FORMAT } from './nameList.ts';
import { NumbersPage } from './NumbersPage.tsx';
import { OverviewPage, type ViewLink } from './OverviewPage.tsx';
import { TownChooser } from './sections/TownChooser.tsx';

/** The town the page opens on when the address names none. */
const DEFAULT_TOWN_KEY = 'metuchen';

/** The query parameter that names the chosen town. */
const TOWN_PARAMETER = 'town';

/** The query parameter that names the compared towns, separated by commas. */
const COMPARE_PARAMETER = 'compare';

/** The query parameter that names the page about the town. */
const VIEW_PARAMETER = 'view';

/** The pages about a town. The address names only the numbers page, since the overview is what the site opens on. */
type TownView = 'overview' | 'numbers';

/** The page the address names: the overview, unless it asks for the numbers. */
function viewFromAddress(): TownView {
  return new URLSearchParams(window.location.search).get(VIEW_PARAMETER) === 'numbers' ? 'numbers' : 'overview';
}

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

/** The address of a page about a focal town, with the towns it is compared with. */
function addressOf(focalKey: string, comparedKeys: string[], view: TownView): string {
  const url = new URL(window.location.href);
  url.searchParams.set(TOWN_PARAMETER, focalKey);
  url.searchParams.set(COMPARE_PARAMETER, comparedKeys.join(','));
  if (view === 'overview') {
    url.searchParams.delete(VIEW_PARAMETER);
  } else {
    url.searchParams.set(VIEW_PARAMETER, view);
  }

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

/** The most compared towns that the line under the town's name lists. With more, it gives their number. */
const MOST_NAMES_IN_HINT = 5;

function App(): ReactElement {
  const [facts, setFacts] = useState(townFromAddress);
  const [comparedKeys, setComparedKeys] = useState(() => comparedFromAddress(townFromAddress()));
  const [view, setView] = useState(viewFromAddress);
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
    window.history.replaceState(null, '', addressOf(facts.key, comparedKeys, view));
    document.title = `${facts.place}${view === 'numbers' ? ' in numbers' : ''}: munibudget`;
  }, [facts, comparedKeys, view]);

  // Back and Forward move between the towns and pages that links led to.
  useEffect(() => {
    function handlePopState(): void {
      const town = townFromAddress();
      setFacts(town);
      setComparedKeys(comparedFromAddress(town));
      setView(viewFromAddress());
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

  /** Switches to a page about the same town, from its top, unless the click on its link asked for a new tab. */
  function handleViewClick(event: MouseEvent<HTMLAnchorElement>, newView: TownView): void {
    if (isModifiedClick(event)) {
      return;
    }

    event.preventDefault();
    if (newView !== view) {
      window.history.pushState(null, '', addressOf(facts.key, comparedKeys, newView));
      setSelectedMetric(null);
      setOpenedParts([]);
      setView(newView);
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /** The address and click handler of a link to a page about the town. */
  function linkTo(linkedView: TownView): ViewLink {
    return {
      href: addressOf(facts.key, comparedKeys, linkedView),
      onClick: (event) => handleViewClick(event, linkedView),
    };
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
    (town: TownFacts): string => addressOf(town.key, swapped(comparedKeys, town.key, facts.key), view),
    [comparedKeys, facts, view],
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
          <nav className="view-tabs" aria-label={`Pages about ${facts.place}`}>
            <a {...linkTo('overview')} aria-current={view === 'overview' ? 'page' : undefined}>
              Overview
            </a>
            <a {...linkTo('numbers')} aria-current={view === 'numbers' ? 'page' : undefined}>
              All the numbers
            </a>
          </nav>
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
        </header>

        {/* Each town's page starts fresh, so a switch shows nothing left over from the last town. */}
        <div key={facts.key}>
          {view === 'overview' ? (
            <OverviewPage facts={facts} numbersLink={linkTo('numbers')} onChooseTowns={() => setIsChooserOpen(true)} />
          ) : (
            <NumbersPage facts={facts} />
          )}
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
