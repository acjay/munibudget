/**
 * The metric drawer: a panel fixed to the bottom of the screen that explains the number or
 * fact the reader last tapped. It has two tabs:
 *
 * - **Compare:** the focal town's value next to the compared towns' values, largest first, with a bar
 *   for each and a line saying where the focal town ranks. A fact that is a word, such as the
 *   county, has no bars or rank: towns that share the focal town's value come first.
 * - **About:** what the number is, the figures that it is worked out from, and the years and sources of the focal
 *   town's value (see `BreakdownList`).
 *
 * ## Interaction design
 *
 * The drawer is not modal: the page stays scrollable and tappable behind it, so the reader can tap
 * another number and the drawer switches to it. It opens on the Compare tab, and remembers the tab the
 * reader chose for the next number. While it is open, the page is padded at the bottom by the drawer's
 * height, so nothing is hidden under it. The close button or the Escape key closes it, and keyboard
 * focus returns to the number that opened it.
 *
 * In the About tab, a figure that the number is worked out from can be opened in the number's place, and so on down
 * to a figure that a source gives. A Back button then leads to the number before. The page still marks the number
 * that was tapped there, and focus returns to it when the drawer closes.
 *
 * In the Compare tab, each compared town's name is a link that switches the page to that town. The drawer
 * stays open on the same metric, with the same towns, so the reader can go from one to the next.
 */

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from 'react';

import type { TownFacts } from '../data/townFacts.ts';
import { sourceWithId } from '../data/siteSources.ts';
import { CopyLink, SourceLink } from '../sections/SourceLink.tsx';
import { BreakdownList } from './BreakdownList.tsx';
import { useMetrics } from './metricContext.ts';
import {
  formatReading,
  formattedValue,
  absenceOf,
  metricFor,
  type Metric,
  type MetricReading,
  type NumberMetric,
  type TraitMetric,
} from './metrics.ts';

/** The drawer's tabs, in order. */
type DrawerTab = 'compare' | 'about';

/** The tabs' labels, for a metric that is a number and for one that is a word. */
const TAB_LABELS: Record<Metric['kind'], Record<DrawerTab, string>> = {
  number: { compare: 'Compare towns', about: 'About this number' },
  trait: { compare: 'Compare towns', about: 'What this means' },
};

const TABS: DrawerTab[] = ['compare', 'about'];

/** The CSS variable on the page's root that holds the open drawer's height, for the page's bottom padding. */
const DRAWER_HEIGHT_VARIABLE = '--drawer-height';

/** An ordinal for a rank, e.g. "1st", "2nd", "3rd", "4th". */
function ordinal(rank: number): string {
  const lastTwo = rank % 100;
  if (lastTwo >= 11 && lastTwo <= 13) {
    return `${rank}th`;
  }

  const suffixes: Record<number, string> = { 1: 'st', 2: 'nd', 3: 'rd' };

  return `${rank}${suffixes[rank % 10] ?? 'th'}`;
}

/** One town's row in the comparison. */
type ComparisonRow = { town: TownFacts; reading: MetricReading | null; isFocal: boolean };

/** The comparison's rows: towns with a value, largest first, then towns without one. */
function comparisonRows(metric: NumberMetric, focal: TownFacts, compared: TownFacts[]): ComparisonRow[] {
  const rows = [focal, ...compared].map((town) => ({ town, reading: metric.read(town), isFocal: town === focal }));

  return rows.sort((first, second) => {
    if (!first.reading || !second.reading) {
      return (first.reading ? 0 : 1) - (second.reading ? 0 : 1);
    }

    return second.reading.value - first.reading.value;
  });
}

/** The sentence saying where the focal town ranks among the towns with a value. */
function rankSentence(rows: ComparisonRow[], focal: TownFacts): string | null {
  const withValues = rows.filter((row) => row.reading !== null);
  const position = withValues.findIndex((row) => row.isFocal);
  if (position < 0 || withValues.length < 2) {
    return null;
  }

  if (position === 0) {
    return `${focal.place} is the highest of the ${withValues.length} towns shown.`;
  }

  if (position === withValues.length - 1) {
    return `${focal.place} is the lowest of the ${withValues.length} towns shown.`;
  }

  return `${focal.place} is ${ordinal(position + 1)} highest of the ${withValues.length} towns shown.`;
}

/** A town's name in the comparison: a link that switches the page to it, or plain text for the focal town. */
function ComparedTownName({ town }: { town: TownFacts }): ReactElement {
  const { focal, addressOfCompared, visitCompared } = useMetrics();
  if (town === focal) {
    return <>{town.place}</>;
  }

  /** Switches the page without loading it again, unless the reader asked for a new tab or window. */
  function handleClick(event: MouseEvent<HTMLAnchorElement>): void {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();
    visitCompared(town);
  }

  return (
    <a className="metric-compare-link" href={addressOfCompared(town)} onClick={handleClick}>
      {town.place}
    </a>
  );
}

/** The Compare tab for a metric that is a word: each town's value, the focal town and those that share it first. */
function TraitComparePanel({ metric }: { metric: TraitMetric }): ReactElement {
  const { focal, compared } = useMetrics();
  const focalValue = metric.read(focal).value;
  const rows = [focal, ...compared].map((town) => ({ town, value: metric.read(town).value }));
  const matching = rows.filter((row) => row.value === focalValue);
  const others = rows
    .filter((row) => row.value !== focalValue)
    .sort((first, second) => first.value.localeCompare(second.value));

  return (
    <>
      <p className="metric-rank">{metric.summarize({ town: focal, matching: matching.length, shown: rows.length })}</p>
      <ul className="metric-compare" aria-label={`${metric.name}, by town`}>
        {[...matching, ...others].map(({ town, value }) => (
          <li
            key={town.key}
            className={town === focal ? 'metric-compare-row is-trait is-focal' : 'metric-compare-row is-trait'}
          >
            <span className="metric-compare-name">
              <ComparedTownName town={town} />
            </span>
            <span>{value}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Text with a capital letter at its start. */
function capitalized(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/** The Compare tab for a number: every town's value, with bars on one scale. */
function NumberComparePanel({ metric }: { metric: NumberMetric }): ReactElement {
  const { focal, compared } = useMetrics();
  const rows = comparisonRows(metric, focal, compared);
  const scaleMax = Math.max(...rows.map((row) => Math.abs(row.reading?.value ?? 0)));
  const focalYear = metric.read(focal)?.year;
  const sentence = rankSentence(rows, focal);

  return (
    <>
      {sentence && <p className="metric-rank">{sentence}</p>}
      <ul className="metric-compare" aria-label={`${metric.name}, by town`}>
        {rows.map(({ town, reading, isFocal }) => (
          <li key={town.key} className={isFocal ? 'metric-compare-row is-focal' : 'metric-compare-row'}>
            <span className="metric-compare-name">
              <ComparedTownName town={town} />
              {reading && reading.year !== focalYear && <span className="metric-compare-year">{reading.year}</span>}
            </span>
            <span className="metric-compare-track">
              {reading && (
                <span
                  className="metric-compare-bar"
                  style={{ width: `${scaleMax > 0 ? (Math.abs(reading.value) / scaleMax) * 100 : 0}%` }}
                />
              )}
            </span>
            <span className="metric-compare-value">
              {reading ? formatReading(metric, reading) : capitalized(absenceOf(metric.id, town))}
            </span>
          </li>
        ))}
      </ul>
      {rows.some((row) => row.reading?.caveat) && (
        <ul className="note-list">
          {rows
            .filter((row) => row.reading?.caveat)
            .map((row) => (
              <li key={row.town.key}>
                {row.town.place}: {row.reading?.caveat}
              </li>
            ))}
        </ul>
      )}
    </>
  );
}

/** The Compare tab: the focal town next to the compared towns, or how to choose some if there are none. */
function ComparePanel({ metric }: { metric: Metric }): ReactElement {
  const { compared } = useMetrics();
  if (compared.length === 0) {
    return <p className="note">Choose towns to compare with, using the button at the top of the page.</p>;
  }

  return metric.kind === 'trait' ? <TraitComparePanel metric={metric} /> : <NumberComparePanel metric={metric} />;
}

/** The About tab: the metric's definition, method, and the focal town's years and sources. */
function AboutPanel({ metric }: { metric: Metric }): ReactElement {
  const { focal } = useMetrics();
  const numberReading = metric.kind === 'number' ? metric.read(focal) : null;
  const reading = numberReading ?? (metric.kind === 'trait' ? metric.read(focal) : null);

  return (
    <>
      <p>{metric.definition}</p>
      {metric.kind === 'number' && numberReading && (
        <BreakdownList metric={metric} town={focal} reading={numberReading} />
      )}
      {metric.method && <p className="note">{metric.method}</p>}
      {reading ? (
        <>
          <p className="note">
            {focal.place}’s value is from {reading.year}.{reading.caveat ? ` ${reading.caveat}` : ''}
          </p>
          <h3 className="metric-sources-heading">Sources</h3>
          <ul className="metric-sources">
            {[...new Set(reading.sources)].map((id) => (
              <li key={id}>
                <SourceLink id={id} />, <span className="metric-source-publisher">{sourceWithId(id).publisher}</span>
                <CopyLink id={id} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="note">
          {focal.place}: {absenceOf(metric.id, focal)}.
        </p>
      )}
    </>
  );
}

export function MetricDrawer(): ReactElement | null {
  const { focal, selected, openedParts, closeMetric, closePart } = useMetrics();
  const shown = openedParts.at(-1) ?? selected;
  const [tab, setTab] = useState<DrawerTab>('compare');
  const headingId = useId();
  const tabIdBase = useId();
  const drawerRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<Record<DrawerTab, HTMLButtonElement | null>>({ compare: null, about: null });

  // Following a link to a town removes that link, so move keyboard focus to the line that names the new town.
  const valueRef = useRef<HTMLParagraphElement>(null);
  const shownTownRef = useRef(focal);
  useEffect(() => {
    if (shownTownRef.current !== focal) {
      shownTownRef.current = focal;
      valueRef.current?.focus({ preventScroll: true });
    }
  }, [focal]);

  // Opening a figure from a breakdown removes its button, so focus moves to the figure's value. Going back returns
  // focus to that button, which also scrolls it into view.
  const bodyRef = useRef<HTMLDivElement>(null);
  const shownPartsRef = useRef(openedParts);
  useEffect(() => {
    const previousParts = shownPartsRef.current;
    shownPartsRef.current = openedParts;
    if (!selected || previousParts.length === openedParts.length) {
      return;
    }

    bodyRef.current?.scrollTo({ top: 0, behavior: 'instant' });
    const closedPart = previousParts.length > openedParts.length ? previousParts.at(-1) : undefined;
    const button =
      closedPart && bodyRef.current?.querySelector<HTMLButtonElement>(`[data-part-metric="${closedPart}"]`);
    if (button) {
      button.focus();
    } else {
      valueRef.current?.focus({ preventScroll: true });
    }
  }, [openedParts, selected]);

  // Pad the page by the drawer's height while it is open, so nothing is hidden under it.
  useLayoutEffect(() => {
    const drawer = drawerRef.current;
    const root = document.documentElement;
    if (!drawer) {
      root.style.setProperty(DRAWER_HEIGHT_VARIABLE, '0px');

      return;
    }

    const observer = new ResizeObserver(([entry]) =>
      root.style.setProperty(DRAWER_HEIGHT_VARIABLE, `${entry.borderBoxSize[0]?.blockSize ?? 0}px`),
    );
    observer.observe(drawer);

    return () => {
      observer.disconnect();
      root.style.setProperty(DRAWER_HEIGHT_VARIABLE, '0px');
    };
  }, [selected]);

  // Close on Escape, wherever focus is.
  useEffect(() => {
    if (!selected) {
      return;
    }

    function handleKeyDown(event: globalThis.KeyboardEvent): void {
      if (event.key === 'Escape') {
        closeMetric();
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selected, closeMetric]);

  if (!shown) {
    return null;
  }

  const metric = metricFor(shown);
  const previous = openedParts.length > 0 ? (openedParts.at(-2) ?? selected) : null;
  const reading = metric.read(focal);

  /** Moves between the tabs with the arrow keys, as a tab list does. */
  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }

    const next = TABS[(TABS.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <aside ref={drawerRef} className="metric-drawer" aria-labelledby={headingId}>
      <div className="metric-drawer-header">
        <div>
          {previous && (
            <button type="button" className="metric-drawer-back" onClick={closePart}>
              <span aria-hidden="true">‹ </span>
              <span className="visually-hidden">Back to </span>
              {metricFor(previous).name}
            </button>
          )}
          <h2 id={headingId} className="metric-drawer-name">
            {metric.name}
          </h2>
          <p ref={valueRef} className="metric-drawer-value" tabIndex={-1}>
            {focal.place}: <strong>{formattedValue(metric, focal) ?? absenceOf(metric.id, focal)}</strong>
            {reading && <span className="metric-drawer-year"> · {reading.year}</span>}
          </p>
        </div>
        <button type="button" className="metric-drawer-close" aria-label="Close" onClick={closeMetric}>
          ×
        </button>
      </div>

      <div className="metric-drawer-tabs" role="tablist" aria-label={metric.name}>
        {TABS.map((candidate) => (
          <button
            key={candidate}
            ref={(element) => {
              tabRefs.current[candidate] = element;
            }}
            type="button"
            role="tab"
            id={`${tabIdBase}-${candidate}`}
            aria-selected={tab === candidate}
            aria-controls={`${tabIdBase}-${candidate}-panel`}
            tabIndex={tab === candidate ? 0 : -1}
            className={tab === candidate ? 'metric-drawer-tab is-active' : 'metric-drawer-tab'}
            onClick={() => setTab(candidate)}
            onKeyDown={handleTabKeyDown}
          >
            {TAB_LABELS[metric.kind][candidate]}
          </button>
        ))}
      </div>

      <div
        ref={bodyRef}
        className="metric-drawer-body"
        role="tabpanel"
        id={`${tabIdBase}-${tab}-panel`}
        aria-labelledby={`${tabIdBase}-${tab}`}
      >
        {tab === 'compare' ? <ComparePanel metric={metric} /> : <AboutPanel metric={metric} />}
      </div>
    </aside>
  );
}
