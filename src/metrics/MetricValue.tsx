/**
 * A tappable number: a value on the page that opens the drawer at the bottom of the screen, with the
 * number's meaning and sources on one tab and the compared towns' values on the other.
 */

import type { ReactElement, ReactNode } from 'react';

import { useMetrics } from './metricContext.ts';
import { formatMetric, metricFor, type MetricId } from './metrics.ts';

type MetricValueProps = {
  id: MetricId;

  /** What to show, if not the focal town's value in the metric's format, e.g. "$4,043 per student". */
  children?: ReactNode;
};

export function MetricValue({ id, children }: MetricValueProps): ReactElement {
  const { focal, selected, openMetric } = useMetrics();
  const metric = metricFor(id);
  const reading = metric.read(focal);
  const formatted = reading ? formatMetric(metric.format, reading.value) : 'not collected';

  return (
    <button
      type="button"
      className={selected === id ? 'metric-value is-selected' : 'metric-value'}
      aria-label={`${formatted}, ${metric.name}. Show what it means and how other towns compare.`}
      aria-pressed={selected === id}
      onClick={(event) => openMetric(id, event.currentTarget)}
    >
      {children ?? formatted}
    </button>
  );
}
