/**
 * The page for one town's finances: a header for choosing the town and those it is compared with, and two views of the
 * chosen town, each with its own tab:
 *
 * - The overview (see `OverviewPage`), which a town opens on. It starts from the property tax bill, for a reader who
 *   is new to the subject.
 * - The numbers (see `NumbersPage`), with every figure the site has for the town.
 *
 * The chosen town is the focal town. The header's button opens the town chooser (see `TownChooser`), for changing the
 * focal town and choosing up to ten towns to compare it with. Everything underlined on the page can be tapped: it opens
 * a drawer at the bottom of the screen with what the number means, and the compared towns' values (see `MetricDrawer`).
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
import { isModifiedClick } from './isModifiedClick.ts';
import type { CostView } from './costView.ts';
import type { TownFacts } from './data/townFacts.ts';
import { TOWNS } from './data/towns.ts';
import { MetricContext, type MetricState } from './metrics/metricContext.ts';
import { MetricDrawer } from './metrics/MetricDrawer.tsx';
import type { MetricId, NumberMetricId } from './metrics/metrics.ts';
import { NAME_LIST_FORMAT } from './nameList.ts';
import { NumbersPage } from './NumbersPage.tsx';
import { OverviewPage } from './OverviewPage.tsx';
import type { PageLink } from './pageLink.ts';
import { SiteFooter } from './sections/SiteFooter.tsx';
import { SiteName } from './sections/SiteName.tsx';
import { TownChooser } from './sections/TownChooser.tsx';
import { townAddressOf, type TownAddress, type TownView } from './siteAddress.ts';
import { comparedTowns, withFocal, type TownSelection } from './townSelection.ts';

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

type TownPageProps = {
  /** The towns, the page about them, and the view of their costs. */
  address: TownAddress;

  /** The link to the home page. */
  homeLink: PageLink;

  /** The link to the disclaimer on the home page. */
  disclaimerLink: PageLink;

  /** Called when the reader changes the towns in the chooser, which stays on the same entry of the browser's history. */
  onSelect: (selection: TownSelection) => void;

  /** Called when the reader changes what the section on the cost of services shows, also on the same entry. */
  onChangeCostView: (costView: CostView) => void;

  /** Called when the reader follows a link to other towns or another view. */
  onVisit: (address: TownAddress) => void;
};

export function TownPage({
  address,
  homeLink,
  disclaimerLink,
  onSelect,
  onChangeCostView,
  onVisit,
}: TownPageProps): ReactElement {
  const { selection, view, costView } = address;
  const { focal: facts, comparedKeys } = selection;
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

  useEffect(() => {
    document.title = `${facts.place}${view === 'numbers' ? ' in numbers' : ''}: munibudget`;
  }, [facts, view]);

  function viewTown(key: string): void {
    const town = TOWNS.find((candidate) => candidate.key === key);
    if (town) {
      onSelect(withFocal(selection, town));
    }
  }

  /** Switches to a page about the same town, from its top, unless the click on its link asked for a new tab. */
  function handleViewClick(event: MouseEvent<HTMLAnchorElement>, newView: TownView): void {
    if (isModifiedClick(event)) {
      return;
    }

    event.preventDefault();
    if (newView !== view) {
      setSelectedMetric(null);
      setOpenedParts([]);
      onVisit({ ...address, view: newView });
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /** The address and click handler of a link to a page about the town. */
  function linkTo(linkedView: TownView): PageLink {
    return {
      href: townAddressOf({ ...address, view: linkedView }),
      onClick: (event) => handleViewClick(event, linkedView),
    };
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
    (town: TownFacts): string => townAddressOf({ ...address, selection: withFocal(address.selection, town) }),
    [address],
  );

  const visitCompared = useCallback(
    (town: TownFacts): void => {
      metricPositionRef.current = positionOfMetric(metricTriggerRef.current, metricPositionRef.current);
      shouldKeepPositionRef.current = true;
      onVisit({ ...address, selection: withFocal(address.selection, town) });
    },
    [onVisit, address],
  );

  const compared = useMemo(() => comparedTowns(comparedKeys), [comparedKeys]);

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
            <p className="site-name">
              <SiteName homeLink={homeLink} />
            </p>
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
            <OverviewPage
              facts={facts}
              costView={costView}
              onChangeCostView={onChangeCostView}
              numbersLink={linkTo('numbers')}
              onChooseTowns={() => setIsChooserOpen(true)}
            />
          ) : (
            <NumbersPage facts={facts} />
          )}
        </div>

        <SiteFooter disclaimerLink={disclaimerLink} />
      </main>
      <MetricDrawer />
      {isChooserOpen && (
        <TownChooser
          towns={TOWNS}
          selection={selection}
          onView={viewTown}
          onChangeCompared={(keys) => onSelect({ ...selection, comparedKeys: keys })}
          onClose={() => setIsChooserOpen(false)}
        />
      )}
    </MetricContext.Provider>
  );
}
