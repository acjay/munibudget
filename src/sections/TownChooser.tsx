/**
 * The town chooser: a dialog for choosing the town to view, or the towns to compare it with, from every
 * New Jersey municipality. Its main pieces:
 *
 * - **A search box,** which filters the towns as the reader types.
 * - **The chosen towns,** when choosing towns to compare, with a button to remove each one.
 * - **The listing,** which shows one of two panes: the counties, or the towns of one county or of all.
 *
 * ## Interaction design
 *
 * The listing starts with the counties, and says how many towns are selected in those that have any.
 * Choosing a county, or "All counties", moves on to its towns, and a back button returns to the
 * counties. Typing a search while the counties are showing searches every town in the state. A search
 * inside a county stays there, and when other counties have matches too, a button offers to show them.
 *
 * A chosen town is in bold with a checkmark after its name. A town that cannot be chosen is gray, and a
 * tooltip says why: usually that the site has no data for it yet. The tooltip shows when a mouse is over
 * the town or a finger taps it. Screen readers get the same words as the button's description.
 *
 * Choosing a town to view closes the dialog. Choosing towns to compare takes effect at once and leaves
 * it open, so that several can be chosen; the Done button closes it. So do the close button, the Escape
 * key and a click outside the dialog, and keyboard focus then returns to the button that opened it.
 */

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type SyntheticEvent,
} from 'react';

import directoryJson from '../data/municipalities.json';
import { parseDirectory, searchDirectory, type Municipality } from '../data/municipalityDirectory.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { MAX_COMPARED_TOWNS } from '../metrics/metricContext.ts';

/** Every municipality in the state, checked when the page loads, sorted by county and name. */
const DIRECTORY = parseDirectory(directoryJson);

/** Every county with its municipalities, in alphabetical order. */
const COUNTY_GROUPS = searchDirectory(DIRECTORY, '', null);

/** The listing's pane: the counties, or the towns of one county, or of every county if `county` is null. */
type Pane = { kind: 'counties' } | { kind: 'towns'; county: string | null };

/** An open tooltip: its text, and the point in the window, in pixels, that its bottom edge is centered on. */
type Tooltip = { text: string; left: number; top: number };

/** The least room, in pixels, between a tooltip's center and the window's sides, so that its text fits. */
const TOOLTIP_SIDE_ROOM = 120;

/** What the chooser is for: choosing the town to view, or the towns to compare it with. */
export type ChooserPurpose = 'view' | 'compare';

type TownChooserProps = {
  purpose: ChooserPurpose;

  /** The towns the site has data for. */
  towns: TownFacts[];

  /** The town being viewed. */
  focal: TownFacts;

  /** The towns it is compared with. */
  compared: TownFacts[];

  /** Called with a town's key when the reader chooses it to view. */
  onView: (key: string) => void;

  /** Called with a town's key when the reader adds it to the comparison or removes it. */
  onToggleCompared: (key: string) => void;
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
  purpose,
  towns,
  focal,
  compared,
  onView,
  onToggleCompared,
  onClearCompared,
  onClose,
}: TownChooserProps): ReactElement {
  const [query, setQuery] = useState('');
  const [chosenPane, setChosenPane] = useState<Pane>({ kind: 'counties' });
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

  function handleView(key: string): void {
    onView(key);
    closeDialog();
  }

  /** Removes a chosen town. Its button goes away, so keyboard focus moves to the heading. */
  function handleRemove(key: string): void {
    onToggleCompared(key);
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

    if (purpose === 'compare' && town.key === focal.key) {
      return 'The town you are viewing';
    }

    if (purpose === 'compare' && isFull && !compared.includes(town)) {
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

  /** One municipality's button in the list. */
  function renderEntry(municipality: Municipality): ReactElement {
    const town = towns.find((candidate) => candidate.stateCode === municipality.stateCode);
    const reason = unavailableReason(town);

    // The button is marked as disabled rather than being disabled, since a disabled button gets no
    // mouse events, which the tooltip needs. The Tab key skips it.
    if (!town || reason !== null) {
      return (
        <button
          type="button"
          className="chooser-entry is-unavailable"
          aria-disabled="true"
          aria-description={reason ?? undefined}
          tabIndex={-1}
          onMouseEnter={(event) => showTooltip(event, reason ?? '')}
          onMouseLeave={() => setTooltip(null)}
          onClick={(event) => showTooltip(event, reason ?? '')}
        >
          <span className="chooser-entry-name">{municipality.name}</span>
        </button>
      );
    }

    const isChosen = purpose === 'view' ? town.key === focal.key : compared.includes(town);

    return (
      <button
        type="button"
        className={isChosen ? 'chooser-entry is-chosen' : 'chooser-entry'}
        aria-pressed={purpose === 'compare' ? isChosen : undefined}
        aria-current={purpose === 'view' && isChosen ? 'true' : undefined}
        onClick={() => (purpose === 'view' ? handleView(town.key) : onToggleCompared(town.key))}
      >
        <span className="chooser-entry-name">{municipality.name}</span>
        {isChosen && (
          <span className="chooser-check" aria-hidden="true">
            ✓
          </span>
        )}
      </button>
    );
  }

  /** The pane of counties, each a button that leads to its towns. */
  function renderCounties(): ReactElement {
    const selected = purpose === 'view' ? [focal] : compared;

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
        {groups.map((group) => (
          <section key={group.county} aria-label={`${group.county} County`}>
            <h3>{group.county} County</h3>
            <ul className="chooser-towns">
              {group.municipalities.map((municipality) => (
                <li key={municipality.stateCode}>{renderEntry(municipality)}</li>
              ))}
            </ul>
          </section>
        ))}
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
            {purpose === 'view' ? 'Choose a town' : `Compare ${focal.place} with`}
          </h2>
          <button type="button" className="metric-drawer-close" aria-label="Close" onClick={closeDialog}>
            ×
          </button>
        </div>

        <div className="chooser-search">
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
        </div>

        {purpose === 'compare' && (
          <div className="chooser-chosen">
            <div className="chooser-chosen-summary">
              <p>
                {compared.length} of {MAX_COMPARED_TOWNS} selected{isFull && '. Remove one to add another.'}
              </p>
              {compared.length > 0 && (
                <button type="button" className="chooser-link" onClick={handleClear}>
                  Clear all
                </button>
              )}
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
        )}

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

        {tooltip && (
          <div className="chooser-tooltip" aria-hidden="true" style={{ left: tooltip.left, top: tooltip.top }}>
            {tooltip.text}
          </div>
        )}

        {purpose === 'compare' && (
          <div className="chooser-footer">
            <button type="button" className="chooser-done" onClick={closeDialog}>
              Done
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
