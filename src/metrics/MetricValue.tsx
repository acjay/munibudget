/**
 * A tappable value, a number or a word such as the town's county, that opens the drawer at the bottom of the screen, with the
 * number's meaning and sources on one tab and the compared towns' values on the other.
 */

import type { ReactElement, ReactNode } from 'react';

import type { TownFacts } from '../data/townFacts.ts';
import { useMetrics } from './metricContext.ts';
import { absenceOf, formattedValue, metricFor, type MetricId } from './metrics.ts';

type MetricValueProps = {
  id: MetricId;

  /** The town whose value to show, if not the focal town. The drawer that it opens is about the focal town, and lists both. */
  town?: TownFacts;

  /** What to show, if not the town's value in the metric's format, e.g. "$4,043 per student". */
  children?: ReactNode;
};

export function MetricValue({ id, town, children }: MetricValueProps): ReactElement {
  const { focal, selected, openMetric } = useMetrics();
  const metric = metricFor(id);
  const shownTown = town ?? focal;
  const formatted = formattedValue(metric, shownTown) ?? absenceOf(id, shownTown);

  return (
    <button
      type="button"
      className={selected === id ? 'metric-value is-selected' : 'metric-value'}
      aria-label={`${formatted}, ${metric.name}${shownTown === focal ? '' : ` in ${shownTown.place}`}. Show what it means and how other towns compare.`}
      aria-pressed={selected === id}
      onClick={(event) => openMetric(id, event.currentTarget)}
    >
      {children ?? formatted}
    </button>
  );
}
