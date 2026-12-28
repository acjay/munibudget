/**
 * The state that every tappable number on the page shares: the focal town, the towns it is compared
 * with, and which metric, if any, the drawer at the bottom of the screen is showing. It also has what a link
 * to one of the compared towns needs.
 *
 * `App` provides it; `MetricValue`, the drawer and the charts read it with `useMetrics`.
 */

import { createContext, useContext } from 'react';

import type { TownFacts } from '../data/townFacts.ts';
import type { MetricId, NumberMetricId } from './metrics.ts';

/** The most towns the focal town can be compared with at once. */
export const MAX_COMPARED_TOWNS = 10;

/** How many towns, the nearest ones, the focal town is compared with until the reader chooses others. */
export const DEFAULT_COMPARED_TOWNS = 5;

/** What `useMetrics` gives: the towns, the open metric, and the functions that change them. */
export type MetricState = {
  /** The town the page is about. */
  focal: TownFacts;

  /** The towns the reader chose to compare it with, without the focal town. */
  compared: TownFacts[];

  /** The metric that the reader tapped on the page, or null if the drawer is closed. The page marks it. */
  selected: MetricId | null;

  /**
   * The metrics that the reader opened inside the drawer, one from the breakdown of the last, starting from
   * `selected`. The drawer shows the last of them, or `selected` if there are none.
   */
  openedParts: NumberMetricId[];

  /**
   * Opens the drawer on a metric. Takes the element that was tapped, so that closing the drawer can
   * return keyboard focus to it.
   */
  openMetric: (id: MetricId, trigger: HTMLElement | SVGElement | null) => void;
  closeMetric: () => void;

  /** Shows a figure from the breakdown of the metric in the drawer, in its place. */
  openPart: (id: NumberMetricId) => void;

  /** Returns to the metric that `openPart` was last called from. */
  closePart: () => void;

  /** The address of the page about a compared town, with the focal town in its place in the comparison. */
  addressOfCompared: (town: TownFacts) => string;

  /** Switches the page to a compared town, as a visit to `addressOfCompared`, so that Back returns. */
  visitCompared: (town: TownFacts) => void;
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
