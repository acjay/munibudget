/**
 * The state that every tappable number on the page shares: the focal town, the towns it is compared
 * with, and which metric, if any, the drawer at the bottom of the screen is showing.
 *
 * `App` provides it; `MetricValue`, the drawer and the charts read it with `useMetrics`.
 */

import { createContext, useContext } from 'react';

import type { TownFacts } from '../data/townFacts.ts';
import type { MetricId } from './metrics.ts';

/** The most towns the focal town can be compared with at once. */
export const MAX_COMPARED_TOWNS = 10;

/** How many towns, the nearest ones, the focal town is compared with until the reader chooses others. */
export const DEFAULT_COMPARED_TOWNS = 5;

/** What `useMetrics` gives: the towns, the open metric, and the functions that open and close it. */
export type MetricState = {
  /** The town the page is about. */
  focal: TownFacts;

  /** The towns the reader chose to compare it with, without the focal town. */
  compared: TownFacts[];

  /** The metric the drawer shows, or null if it is closed. */
  selected: MetricId | null;

  /**
   * Opens the drawer on a metric. Takes the element that was tapped, so that closing the drawer can
   * return keyboard focus to it.
   */
  openMetric: (id: MetricId, trigger: HTMLElement | SVGElement | null) => void;
  closeMetric: () => void;
};

export const MetricContext = createContext<MetricState | null>(null);

/** The shared metric state. Throws if used outside `App`'s provider, which is a mistake in the page's code. */
export function useMetrics(): MetricState {
  const state = useContext(MetricContext);
  if (!state) {
    throw new Error('useMetrics needs a MetricContext provider above it.');
  }

  return state;
}
