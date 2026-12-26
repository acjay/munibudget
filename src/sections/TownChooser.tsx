/**
 * The town chooser: a dialog that lists every New Jersey municipality by county, for choosing the town
 * to view or the towns to compare it with. Its main pieces:
 *
 * - **A search box and a county menu,** which narrow the list as the reader types or chooses.
 * - **The list,** grouped by county. Towns the site has no data for are gray and cannot be chosen.
 * - **The chosen towns,** when choosing towns to compare, with a button to remove each one.
 *
 * ## Interaction design
 *
 * The chooser opens on the viewed town's county, because the list for the whole state starts with
 * counties that have no data yet. A search stays within the chosen county, and when other counties have
 * matches too, a button offers to show them.
 *
 * Choosing a town to view closes the dialog. Choosing towns to compare takes effect at once and leaves
 * it open, so that several can be chosen; the Done button closes it. So do the close button, the Escape
 * key and a click outside the dialog, and keyboard focus then returns to the button that opened it.
 */

import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactElement } from 'react';

import directoryJson from '../data/municipalities.json';
import { parseDirectory, searchDirectory, type Municipality } from '../data/municipalityDirectory.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { MAX_COMPARED_TOWNS } from '../metrics/metricContext.ts';

/** Every municipality in the state, checked when the page loads, sorted by county and name. */
const DIRECTORY = parseDirectory(directoryJson);

/** Every county, in alphabetical order. */
const COUNTIES = [...new Set(DIRECTORY.map((municipality) => municipality.county))];

/** The county menu's value for every county. No county has an empty name. */
const ALL_COUNTIES = '';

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
  const [county, setCounty] = useState<string | null>(focal.county);
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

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

  const groups = searchDirectory(DIRECTORY, query, county);
  const foundCount = countFound(query, county);
  const foundElsewhere = query.trim() === '' ? 0 : countFound(query, null) - foundCount;
  const isFull = compared.length >= MAX_COMPARED_TOWNS;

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

  /** One municipality's entry in the list: gray text if it has no data, otherwise a button or a checkbox. */
  function renderEntry(municipality: Municipality): ReactElement {
    const town = towns.find((candidate) => candidate.stateCode === municipality.stateCode);
    if (!town) {
      return (
        <span className="chooser-entry is-unavailable">
          {municipality.name}
          <span className="visually-hidden"> (no data yet)</span>
        </span>
      );
    }

    const isFocal = town.key === focal.key;
    if (purpose === 'view') {
      return (
        <button
          type="button"
          className={isFocal ? 'chooser-entry is-chosen' : 'chooser-entry'}
          aria-current={isFocal ? 'true' : undefined}
          onClick={() => handleView(town.key)}
        >
          {municipality.name}
        </button>
      );
    }

    if (isFocal) {
      return (
        <span className="chooser-entry is-unavailable">
          {municipality.name} <span className="chooser-entry-note">(viewing)</span>
        </span>
      );
    }

    const isChosen = compared.includes(town);

    return (
      <label className={isChosen ? 'chooser-entry is-chosen' : 'chooser-entry'}>
        <input
          type="checkbox"
          checked={isChosen}
          disabled={!isChosen && isFull}
          onChange={() => onToggleCompared(town.key)}
        />
        {municipality.name}
      </label>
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

        <div className="chooser-filters">
          <input
            ref={searchRef}
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            aria-label="Search towns"
            placeholder="Search towns"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label="County"
            value={county ?? ALL_COUNTIES}
            onChange={(event) => setCounty(event.target.value === ALL_COUNTIES ? null : event.target.value)}
          >
            <option value={ALL_COUNTIES}>All counties</option>
            {COUNTIES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        {purpose === 'compare' && (
          <div className="chooser-chosen">
            <p>
              {compared.length} of {MAX_COMPARED_TOWNS} chosen{isFull && '. Remove one to add another.'}
            </p>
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
                <button type="button" className="chooser-link" onClick={handleClear}>
                  Clear all
                </button>
              </div>
            )}
          </div>
        )}

        <div className="chooser-list">
          <p className="chooser-status" role="status">
            {foundCount === 0
              ? `No towns match${county === null ? '' : ` in ${county} County`}.`
              : `${townCount(foundCount)}. Towns in gray have no data yet.`}
          </p>
          {foundElsewhere > 0 && (
            <button type="button" className="chooser-link" onClick={() => setCounty(null)}>
              {foundCount > 0 ? `Show ${foundElsewhere} more` : `Show ${townCount(foundElsewhere)}`} in other counties
            </button>
          )}
          {groups.map((group) => (
            <section key={group.county} aria-label={`${group.county} County`}>
              <h3>{group.county} County</h3>
              <ul>
                {group.municipalities.map((municipality) => (
                  <li key={municipality.stateCode}>{renderEntry(municipality)}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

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
