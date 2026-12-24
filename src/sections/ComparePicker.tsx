/**
 * The compare picker: a row of toggle buttons, one for each town other than the focal one, that
 * chooses which towns the metric drawer compares the focal town with, up to `MAX_COMPARED_TOWNS`.
 */

import type { ReactElement } from 'react';

import type { TownFacts } from '../data/townFacts.ts';
import { MAX_COMPARED_TOWNS } from '../metrics/metricContext.ts';

type ComparePickerProps = {
  towns: TownFacts[];
  focal: TownFacts;

  /** The keys of the towns chosen for comparison. */
  comparedKeys: string[];
  onToggle: (key: string) => void;
};

export function ComparePicker({ towns, focal, comparedKeys, onToggle }: ComparePickerProps): ReactElement {
  const isFull = comparedKeys.length >= MAX_COMPARED_TOWNS;

  return (
    <div className="compare-picker" role="group" aria-label={`Towns to compare ${focal.place} with`}>
      <p className="compare-picker-label">
        Compare with <span className="compare-picker-limit">(up to {MAX_COMPARED_TOWNS})</span>
      </p>
      <div className="compare-picker-towns">
        {towns
          .filter((town) => town.key !== focal.key)
          .map((town) => {
            const isChosen = comparedKeys.includes(town.key);

            return (
              <button
                key={town.key}
                type="button"
                className={isChosen ? 'compare-chip is-chosen' : 'compare-chip'}
                aria-pressed={isChosen}
                disabled={!isChosen && isFull}
                onClick={() => onToggle(town.key)}
              >
                {town.place}
              </button>
            );
          })}
      </div>
      <p className="compare-picker-hint">Tap any underlined number to see what it means and how these towns compare.</p>
    </div>
  );
}
