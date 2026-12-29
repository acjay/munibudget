/**
 * How the number in the drawer is worked out: a list of the figures that it comes from, each with its sign, its year and
 * its source, and what they come to. A figure that is a metric of its own is a button that opens it in the
 * drawer, where Back returns here. The other figures link to the documents that they come from.
 */

import type { ReactElement } from 'react';

import type { TownFacts } from '../data/townFacts.ts';
import { SourceLink } from '../sections/SourceLink.tsx';
import {
  breakdownOf,
  formatExact,
  UNBROKEN_METRICS,
  type Breakdown,
  type BreakdownPart,
  type UnbrokenReason,
} from './breakdowns.ts';
import { useMetrics } from './metricContext.ts';
import type { MetricReading, NumberMetric } from './metrics.ts';

/** What the page says of a metric that has no breakdown. */
const UNBROKEN_NOTES: Record<UnbrokenReason, string> = {
  given: 'This figure is shown as its source gives it.',
  counted: 'munibudget counts this from the records in its source, which does not print the count.',
};

/** What the page says above a breakdown's figures. */
function introductionOf(breakdown: Breakdown): string {
  if (breakdown.kind !== 'sum') {
    return 'munibudget works this out from two figures:';
  }

  if (breakdown.isPrinted) {
    return 'The budget prints this total. The money comes from:';
  }

  if (breakdown.parts.length > 1) {
    return 'munibudget adds these figures up:';
  }

  return breakdown.parts[0].metric ? 'All of it is one figure:' : 'This is one figure from its source:';
}

/** The sign before a breakdown's figure, as it is written and as a screen reader says it, or null for the first figure. */
function signOf(breakdown: Breakdown, index: number): { symbol: string; spoken: string } | null {
  if (breakdown.kind === 'sum' && breakdown.parts[index].value < 0) {
    return { symbol: '−', spoken: 'minus' };
  }

  if (index === 0) {
    return null;
  }

  switch (breakdown.kind) {
    case 'sum':
      return { symbol: '+', spoken: 'plus' };
    case 'product':
      return { symbol: '×', spoken: 'times' };
    case 'quotient':
      return { symbol: '÷', spoken: 'divided by' };
    case 'change':
      return { symbol: '÷', spoken: 'compared with' };
  }
}

/** One figure's row: its sign, name, value and year, then what it covers and where it comes from. */
function PartRow({ breakdown, index }: { breakdown: Breakdown; index: number }): ReactElement {
  const { openPart } = useMetrics();
  const part: BreakdownPart = breakdown.parts[index];
  const sign = signOf(breakdown, index);
  const { metric } = part;

  // The parts of a printed total are all from the one budget that prints it, which is listed below them.
  const hasOwnSource = !(breakdown.kind === 'sum' && breakdown.isPrinted);

  // In a sum, the sign before the figure shows that it is taken off.
  const value = formatExact(part.format, breakdown.kind === 'sum' ? Math.abs(part.value) : part.value);

  return (
    <li className="breakdown-row">
      <span className="breakdown-sign">
        {sign && (
          <>
            <span aria-hidden="true">{sign.symbol}</span>
            <span className="visually-hidden">{sign.spoken} </span>
          </>
        )}
      </span>
      {metric ? (
        <button
          type="button"
          className="breakdown-part breakdown-open"
          data-part-metric={metric}
          aria-label={`${part.name}, ${value}. Show how it is worked out.`}
          onClick={() => openPart(metric)}
        >
          <span className="breakdown-name">{part.name}</span>
          <span className="breakdown-value">
            {value}
            <span className="breakdown-arrow" aria-hidden="true">
              ›
            </span>
          </span>
        </button>
      ) : (
        <span className="breakdown-part">
          <span>{part.name}</span>
          <span className="breakdown-value">{value}</span>
        </span>
      )}
      <div className="breakdown-detail">
        {part.note && <div>{part.note}</div>}
        {hasOwnSource && (
          <div>
            {part.year}
            {!metric &&
              [...new Set(part.sources)].map((id) => (
                <span key={id}>
                  {' · '}
                  <SourceLink id={id} />
                </span>
              ))}
          </div>
        )}
      </div>
    </li>
  );
}

type BreakdownListProps = {
  metric: NumberMetric;
  town: TownFacts;

  /** The town's value for the metric. */
  reading: MetricReading;
};

/** The breakdown of a metric's value for a town, or a note that a source gives it. */
export function BreakdownList({ metric, town, reading }: BreakdownListProps): ReactElement | null {
  const unbrokenReason = UNBROKEN_METRICS[metric.id];
  if (unbrokenReason) {
    return <p>{UNBROKEN_NOTES[unbrokenReason]}</p>;
  }

  const breakdown = breakdownOf(metric.id, town);
  if (!breakdown) {
    return null;
  }

  return (
    <>
      <h3 className="metric-sources-heading">
        {breakdown.kind === 'sum' && breakdown.isPrinted ? 'What it includes' : 'How it is worked out'}
      </h3>
      <p className="breakdown-introduction">{introductionOf(breakdown)}</p>
      <ul className="breakdown">
        {breakdown.parts.map((part, index) => (
          <PartRow key={part.name} breakdown={breakdown} index={index} />
        ))}
        {(breakdown.kind !== 'sum' || breakdown.parts.length > 1) && (
          <li className="breakdown-row breakdown-total">
            <span className="breakdown-sign" aria-hidden="true">
              =
            </span>
            <span className="breakdown-part">
              <span>{metric.name}</span>
              <span className="breakdown-value">{formatExact(metric.format, reading.value)}</span>
            </span>
          </li>
        )}
      </ul>
    </>
  );
}
