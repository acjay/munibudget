/**
 * The town chooser: a dialog for choosing the town to view and the towns to compare it with, from every New
 * Jersey municipality. Its main pieces:
 *
 * - **The summary,** which names the town being viewed and the towns it is compared with, with a button to
 *   remove each one.
 * - **The search box and the sort menu,** which filter and order the listing.
 * - **The listing,** which shows one of two panes: the counties, or the towns of one county or of all.
 * - **The map** (see `TownMap`), beside the listing, or in its place on a phone, where two buttons switch
 *   between them.
 *
 * ## Interaction design
 *
 * Tapping a town adds it to the comparison or removes it. The View button beside it makes it the town being
 * viewed, and leaves the comparison as it is. A button compares the town with the ones nearest to it. All take effect at once and leave the dialog open. The Done button closes it, and so do the
 * close button, the Escape key and a click outside the dialog. Keyboard focus then returns to the button
 * that opened it.
 *
 * The listing starts with the counties, and says how many towns are selected in those that have any.
 * Choosing a county, or "All counties", moves on to its towns, and a back button returns to the
 * counties. Typing a search while the counties are showing searches every town in the state. A search
 * inside a county stays there, and when other counties have matches too, a button offers to show them.
 *
 * By name, towns are grouped under their counties. By a figure, such as population, they are in one list
 * with their values, and the towns that the site has no figures for come after it. Choosing a figure while
 * the counties are showing moves on to the towns of all counties.
 *
 * The map follows the listing: it shows the whole state, or the county whose towns are listed. Choosing a
 * county on the map lists its towns too. A search fades the towns that do not match it.
 *
 * A compared town is in bold with a checkmark after its name. A town that cannot be chosen is gray, and a
 * tooltip says why: usually that the site has no data for it yet. The tooltip shows when a mouse is over
 * the town or a finger taps it. Screen readers get the same words as the button's description.
 */

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type SyntheticEvent,
} from 'react';

import directoryJson from '../data/municipalities.json';
import { parseDirectory, searchDirectory, type CountyGroup, type Municipality } from '../data/municipalityDirectory.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { MAX_COMPARED_TOWNS } from '../metrics/metricContext.ts';
import { rankTowns, TOWN_SORTS, townSortMetric, type TownSort } from '../metrics/townSorts.ts';
import { useTownMap } from '../data/useTownMap.ts';
import { TownMap } from './TownMap.tsx';

/** Every municipality in the state, checked when the page loads, sorted by county and name. */
const DIRECTORY = parseDirectory(directoryJson);

/** Every county with its municipalities, in alphabetical order. */
const COUNTY_GROUPS = searchDirectory(DIRECTORY, '', null);

/** The listing's pane: the counties, or the towns of one county, or of every county if `county` is null. */
type Pane = { kind: 'counties' } | { kind: 'towns'; county: string | null };

/** An open tooltip: its text, and the point in the window, in pixels, that its bottom edge is centered on. */
type Tooltip = { text: string; left: number; top: number };

/** Which of the listing and the map a phone shows. Wider windows show both. */
type NarrowView = 'list' | 'map';

/** The least room, in pixels, between a tooltip's center and the window's sides, so that its text fits. */
const TOOLTIP_SIDE_ROOM = 120;

/** The sort menu's value for the order by name. The other values are the figures' names. */
const SORT_BY_NAME = 'name';

type TownChooserProps = {
  /** The towns the site has data for. */
  towns: TownFacts[];

  /** The town being viewed. */
  focal: TownFacts;

  /** The towns it is compared with. */
  compared: TownFacts[];

  /** Whether it is compared with the towns nearest to it, and no others. */
  isComparedWithNearby: boolean;

  /** Called with a town's key when the reader chooses it to view. */
  onView: (key: string) => void;

  /** Called with a town's key when the reader adds it to the comparison or removes it. */
  onToggleCompared: (key: string) => void;

  /** Called when the reader asks to compare the town with the ones nearest to it, in place of the current ones. */
  onCompareNearby: () => void;
  onClearCompared: () => void;

  /** Called once the dialog has closed, however it was closed. */
  onClose: () => void;
};

/** How many municipalities a search finds. */
function countFound(query: string, county: string | null): number {
  return searchDirectory(DIRECTORY, query, county).reduce((total, group) => total + group.municipalities.length, 0);
}

/** A count of towns in words, e.g. "1 town" or "25 towns". */
function townCount(count: number): string {
  return count === 1 ? '1 town' : `${count} towns`;
}

/** A count of selected towns in words, e.g. "2 selected", or nothing if there are none. */
function selectedCount(count: number): string {
  return count === 0 ? '' : `${count} selected`;
}

export function TownChooser({
  towns,
  focal,
  compared,
  onView,
  isComparedWithNearby,
  onToggleCompared,
  onCompareNearby,
  onClearCompared,
  onClose,
}: TownChooserProps): ReactElement {
  const [query, setQuery] = useState('');
  const [chosenPane, setChosenPane] = useState<Pane>({ kind: 'counties' });
  const [sort, setSort] = useState<TownSort>({ kind: 'name' });
  const mapState = useTownMap();
  const [narrowView, setNarrowView] = useState<NarrowView>('list');
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);

  // Whether the reader just moved between panes with a button, which goes away with its pane.
  const shouldFocusPaneRef = useRef(false);

  // Open as a modal dialog, ready to type in. On a touch screen, focus the heading instead, because
  // focusing the search box would bring up a keyboard that covers the list.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) {
      return;
    }

    dialog.showModal();
    const hasMouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    (hasMouse ? searchRef.current : headingRef.current)?.focus();
  }, []);

  // A search typed over the counties is a search of every town, so it shows the towns.
  const isSearching = query.trim() !== '';
  const pane: Pane = chosenPane.kind === 'counties' && isSearching ? { kind: 'towns', county: null } : chosenPane;
  const paneKey = pane.kind === 'counties' ? 'counties' : `towns of ${pane.county ?? 'all counties'}`;

  // Move keyboard focus into the new pane, in place of the button that led to it.
  useEffect(() => {
    if (shouldFocusPaneRef.current) {
      shouldFocusPaneRef.current = false;
      paneRef.current?.focus();
    }
  }, [paneKey]);

  // The towns that match the search, for the map to fade the others.
  const matchingCodes = useMemo(
    () =>
      isSearching
        ? new Set(
            searchDirectory(DIRECTORY, query, null).flatMap((group) =>
              group.municipalities.map((municipality) => municipality.stateCode),
            ),
          )
        : null,
    [isSearching, query],
  );

  const isFull = compared.length >= MAX_COMPARED_TOWNS;

  const searchLabel =
    pane.kind === 'towns' && pane.county !== null ? `Search ${pane.county} County` : 'Search all towns';

  function showPane(next: Pane): void {
    shouldFocusPaneRef.current = true;
    setTooltip(null);
    setChosenPane(next);
  }

  function showCounties(): void {
    setQuery('');
    showPane({ kind: 'counties' });
  }

  function closeDialog(): void {
    dialogRef.current?.close();
  }

  /** Closes on a click outside the dialog, which the browser reports as a click on the dialog element itself. */
  function handleDialogClick(event: MouseEvent<HTMLDialogElement>): void {
    if (event.target === event.currentTarget) {
      closeDialog();
    }
  }

  /** Keeps the Escape key that closes the dialog from also closing the metric drawer behind it. */
  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>): void {
    if (event.key === 'Escape') {
      event.nativeEvent.stopPropagation();
    }
  }

  /** Views a town. Its View button goes away, so keyboard focus moves to the heading. */
  function handleView(key: string): void {
    onView(key);
    headingRef.current?.focus();
  }

  function handleSortChange(event: ChangeEvent<HTMLSelectElement>): void {
    const metric = townSortMetric(event.target.value);
    setTooltip(null);
    if (metric === null) {
      setSort({ kind: 'name' });

      return;
    }

    setSort({ kind: 'figure', metric, direction: sort.kind === 'figure' ? sort.direction : 'largestFirst' });

    // The counties have no figures to sort by, so show every town.
    if (pane.kind === 'counties') {
      setChosenPane({ kind: 'towns', county: null });
    }
  }

  /** Removes a chosen town. Its button goes away, so keyboard focus moves to the heading. */
  function handleRemove(key: string): void {
    onToggleCompared(key);
    headingRef.current?.focus();
  }

  /** Compares nearby towns. The button goes away, so keyboard focus moves to the heading. */
  function handleCompareNearby(): void {
    onCompareNearby();
    headingRef.current?.focus();
  }

  function handleClear(): void {
    onClearCompared();
    headingRef.current?.focus();
  }

  /** Why a municipality cannot be chosen, for its tooltip, or null if it can be. */
  function unavailableReason(town: TownFacts | undefined): string | null {
    if (!town) {
      return 'Not yet available';
    }

    if (town.key === focal.key) {
      return 'The town you are viewing';
    }

    if (isFull && !compared.includes(town)) {
      return `${MAX_COMPARED_TOWNS} towns selected: remove one first`;
    }

    return null;
  }

  /** Shows a tooltip above the middle of the entry that the mouse is over, or that was tapped. */
  function showTooltip(event: SyntheticEvent<HTMLElement>, text: string): void {
    const label = event.currentTarget.querySelector('.chooser-entry-name') ?? event.currentTarget;
    const { left, top, width } = label.getBoundingClientRect();
    const center = Math.min(Math.max(left + width / 2, TOOLTIP_SIDE_ROOM), window.innerWidth - TOOLTIP_SIDE_ROOM);
    setTooltip({ text, left: center, top });
  }

  /** The site's figures for a municipality, or undefined if it has none yet. */
  function townOf(municipality: Municipality): TownFacts | undefined {
    return towns.find((candidate) => candidate.stateCode === municipality.stateCode);
  }

  /**
   * One municipality's row in the listing: a button that compares it, then a button that views it. `note` is
   * shown under the name, and `value` at the end, in a list sorted by a figure.
   */
  function renderEntry(municipality: Municipality, note?: string, value?: string): ReactElement {
    const town = townOf(municipality);
    const reason = unavailableReason(town);
    const isFocal = town !== undefined && town.key === focal.key;
    const isCompared = town !== undefined && compared.includes(town);
    const label = (
      <>
        <span className="chooser-entry-label">
          <span className="chooser-entry-name">
            {municipality.name}
            {isCompared && (
              <span className="chooser-check" aria-hidden="true">
                ✓
              </span>
            )}
          </span>
          {note && <span className="chooser-entry-note">{note}</span>}
        </span>
        {value && <span className="chooser-entry-value">{value}</span>}
      </>
    );

    return (
      <div className="chooser-row">
        {town && reason === null ? (
          <button
            type="button"
            className={isCompared ? 'chooser-entry is-chosen' : 'chooser-entry'}
            aria-pressed={isCompared}
            onClick={() => onToggleCompared(town.key)}
          >
            {label}
          </button>
        ) : (
          // The button is marked as disabled rather than being disabled, since a disabled button gets no
          // mouse events, which the tooltip needs. The Tab key skips it.
          <button
            type="button"
            className={isFocal ? 'chooser-entry is-focal' : 'chooser-entry is-unavailable'}
            aria-disabled="true"
            aria-description={reason ?? undefined}
            tabIndex={-1}
            onMouseEnter={(event) => showTooltip(event, reason ?? '')}
            onMouseLeave={() => setTooltip(null)}
            onClick={(event) => showTooltip(event, reason ?? '')}
          >
            {label}
          </button>
        )}
        {isFocal && (
          <span className="chooser-viewing" aria-hidden="true">
            Viewing
          </span>
        )}
        {town && !isFocal && (
          <button
            type="button"
            className="chooser-view"
            aria-label={`View ${town.place}`}
            onClick={() => handleView(town.key)}
          >
            View
          </button>
        )}
      </div>
    );
  }

  /** The pane of counties, each a button that leads to its towns. */
  function renderCounties(): ReactElement {
    const selected = [focal, ...compared];

    return (
      <>
        <button
          type="button"
          className="chooser-county is-all"
          onClick={() => showPane({ kind: 'towns', county: null })}
        >
          All counties <span className="chooser-county-note">{selectedCount(selected.length)}</span>
        </button>
        <ul className="chooser-counties">
          {COUNTY_GROUPS.map((group) => {
            const selectedHere = selected.filter((town) => town.county === group.county).length;

            return (
              <li key={group.county}>
                <button
                  type="button"
                  className="chooser-county"
                  onClick={() => showPane({ kind: 'towns', county: group.county })}
                >
                  {group.county} <span className="chooser-county-note">{selectedCount(selectedHere)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  /** Towns grouped under their counties, by name. */
  function renderByCounty(groups: CountyGroup[]): ReactElement[] {
    return groups.map((group) => (
      <section key={group.county} aria-label={`${group.county} County`}>
        <h3>{group.county} County</h3>
        <ul className="chooser-towns">
          {group.municipalities.map((municipality) => (
            <li key={municipality.stateCode}>{renderEntry(municipality)}</li>
          ))}
        </ul>
      </section>
    ));
  }

  /** Towns in one list in order of a figure, then those the site has no figures for. */
  function renderByFigure(
    groups: CountyGroup[],
    county: string | null,
    figureSort: Extract<TownSort, { kind: 'figure' }>,
  ): ReactElement {
    const found = groups.flatMap((group) => group.municipalities);
    const available = found.map(townOf).filter((town): town is TownFacts => town !== undefined);
    const unavailable = found.filter((municipality) => !townOf(municipality));

    // Towns from several counties say which one each is in, as some share a name.
    const noteFor = (municipality: Municipality): string | undefined =>
      county === null ? municipality.county : undefined;

    return (
      <>
        {available.length > 0 && (
          <section aria-label={county === null ? 'All counties' : `${county} County`}>
            <h3>{county === null ? 'All counties' : `${county} County`}</h3>
            <ol className="chooser-towns is-ranked">
              {rankTowns(available, figureSort.metric, figureSort.direction).map((ranked) => {
                const { town } = ranked;
                const municipality = found.find((candidate) => candidate.stateCode === town.stateCode);

                return (
                  municipality && (
                    <li key={town.key}>
                      {renderEntry(municipality, noteFor(municipality), ranked.value ?? ranked.absence)}
                    </li>
                  )
                );
              })}
            </ol>
          </section>
        )}
        {unavailable.length > 0 && (
          <section aria-label="Not yet available">
            <h3>Not yet available</h3>
            <ul className="chooser-towns">
              {unavailable.map((municipality) => (
                <li key={municipality.stateCode}>{renderEntry(municipality, noteFor(municipality))}</li>
              ))}
            </ul>
          </section>
        )}
      </>
    );
  }

  /** The pane of towns that match the search, in one county or in all, grouped under their counties. */
  function renderTowns(county: string | null): ReactElement {
    const groups = searchDirectory(DIRECTORY, query, county);
    const foundCount = countFound(query, county);
    const foundElsewhere = isSearching ? countFound(query, null) - foundCount : 0;

    return (
      <>
        <button type="button" className="chooser-back" onClick={showCounties}>
          <span aria-hidden="true">‹</span> Counties
        </button>
        <p className={foundCount === 0 ? 'chooser-status' : 'visually-hidden'} role="status">
          {foundCount === 0
            ? `No towns match${county === null ? '' : ` in ${county} County`}.`
            : `${townCount(foundCount)} listed.`}
        </p>
        {sort.kind === 'name' ? renderByCounty(groups) : renderByFigure(groups, county, sort)}
        {foundElsewhere > 0 && (
          <button type="button" className="chooser-link" onClick={() => showPane({ kind: 'towns', county: null })}>
            {foundCount > 0 ? `Show ${foundElsewhere} more` : `Show ${townCount(foundElsewhere)}`} in other counties
          </button>
        )}
      </>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      className="chooser"
      aria-labelledby={headingId}
      onClick={handleDialogClick}
      onKeyDown={handleKeyDown}
      onClose={onClose}
    >
      <div className="chooser-content">
        <div className="chooser-header">
          <h2 id={headingId} ref={headingRef} tabIndex={-1}>
            Choose towns
          </h2>
          <button type="button" className="metric-drawer-close" aria-label="Close" onClick={closeDialog}>
            ×
          </button>
        </div>

        <div className="chooser-chosen">
          <div className="chooser-summary">
            <p role="status">
              Viewing <strong>{focal.place}</strong>, compared with {townCount(compared.length)}
              {isFull && ', the most at once'}.
            </p>
            <div className="chooser-actions">
              {!isComparedWithNearby && (
                <button type="button" className="chooser-link" onClick={handleCompareNearby}>
                  Compare with nearby towns
                </button>
              )}
              {compared.length > 0 && (
                <button type="button" className="chooser-link" onClick={handleClear}>
                  Clear
                </button>
              )}
            </div>
          </div>
          {compared.length > 0 && (
            <div className="chooser-chips">
              {compared.map((town) => (
                <button
                  key={town.key}
                  type="button"
                  className="chooser-chip"
                  aria-label={`Remove ${town.place}`}
                  onClick={() => handleRemove(town.key)}
                >
                  {town.place} <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="chooser-tools">
          <input
            ref={searchRef}
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={query}
            onChange={(event) => {
              setTooltip(null);
              setQuery(event.target.value);
            }}
          />
          <div className="chooser-sort">
            <select
              aria-label="Sort towns by"
              value={sort.kind === 'name' ? SORT_BY_NAME : sort.metric}
              onChange={handleSortChange}
            >
              <option value={SORT_BY_NAME}>Sort by name</option>
              {TOWN_SORTS.map((option) => (
                <option key={option.metric} value={option.metric}>
                  {option.label}
                </option>
              ))}
            </select>
            {sort.kind === 'figure' && (
              <button
                type="button"
                className="chooser-direction"
                onClick={() =>
                  setSort({
                    ...sort,
                    direction: sort.direction === 'largestFirst' ? 'smallestFirst' : 'largestFirst',
                  })
                }
              >
                {sort.direction === 'largestFirst' ? 'Largest first' : 'Smallest first'}
              </button>
            )}
          </div>
        </div>

        <div className="chooser-hint">
          <p>Tap a town to compare it, or View to switch to it.</p>
          <div className="chooser-views" role="group" aria-label="Show towns as">
            {(['list', 'map'] as const).map((view) => (
              <button
                key={view}
                type="button"
                aria-pressed={narrowView === view}
                onClick={() => {
                  setTooltip(null);
                  setNarrowView(view);
                }}
              >
                {view === 'list' ? 'List' : 'Map'}
              </button>
            ))}
          </div>
        </div>

        <div className={narrowView === 'map' ? 'chooser-body is-map' : 'chooser-body'}>
          <div className="chooser-list" onScroll={() => setTooltip(null)}>
            <div
              key={paneKey}
              ref={paneRef}
              className={pane.kind === 'counties' ? 'chooser-pane is-counties' : 'chooser-pane is-towns'}
              role="group"
              aria-label={pane.kind === 'counties' ? 'Counties' : 'Towns'}
              tabIndex={-1}
            >
              {pane.kind === 'counties' ? renderCounties() : renderTowns(pane.county)}
            </div>
          </div>

          <div className="chooser-map">
            {mapState.kind === 'ready' ? (
              <TownMap
                map={mapState.map}
                directory={DIRECTORY}
                towns={towns}
                focal={focal}
                compared={compared}
                county={pane.kind === 'towns' ? pane.county : null}
                matchingCodes={matchingCodes}
                unavailableReason={unavailableReason}
                onChooseCounty={(county) => {
                  setTooltip(null);
                  setChosenPane({ kind: 'towns', county });
                }}
                onShowState={() => {
                  setTooltip(null);
                  setChosenPane({ kind: 'counties' });
                }}
                onView={onView}
                onToggleCompared={onToggleCompared}
              />
            ) : (
              <p className="chooser-status" role="status">
                {mapState.kind === 'loading' ? 'Loading the map…' : 'The map could not be loaded.'}
              </p>
            )}
          </div>
        </div>

        {tooltip && (
          <div className="chooser-tooltip" aria-hidden="true" style={{ left: tooltip.left, top: tooltip.top }}>
            {tooltip.text}
          </div>
        )}

        <div className="chooser-footer">
          <button type="button" className="chooser-done" onClick={closeDialog}>
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
