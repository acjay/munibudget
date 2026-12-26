/**
 * A column chart of a town's population over time: one column for each census, and a lighter one for the
 * Census Bureau's latest estimate. The columns stand at their years along the axis, so that an estimate five
 * years after a census is half as far from it as the census before. The first, the highest and the latest
 * columns print their values. Hovering or focusing any column shows its value, and a table lists them all.
 */

import type { CSSProperties, ReactElement } from 'react';

import type { PopulationCount } from '../data/demographics.ts';
import { DataTable } from './DataTable.tsx';
import { useTooltip } from './tooltip.tsx';

/** The years between censuses. */
const DECADE = 10;

/** The axis names the years that are multiples of this, because naming every census would not fit on a phone. */
const YEARS_BETWEEN_LABELS = 20;

type PopulationChartProps = {
  /** What the chart shows, for its table and for screen readers. */
  label: string;

  /** The counts, oldest first. */
  counts: PopulationCount[];
};

/** A count's kind in words, e.g. "2020 census". */
function describeCount({ year, kind }: PopulationCount): string {
  return kind === 'census' ? `${year} census` : `${year} estimate`;
}

/** Whether the axis names a count's year. */
function hasYearLabel({ year, kind }: PopulationCount): boolean {
  return kind === 'census' && year % YEARS_BETWEEN_LABELS === 0;
}

export function PopulationChart({ label, counts }: PopulationChartProps): ReactElement {
  const tooltip = useTooltip();
  const first = counts[0];
  const latest = counts[counts.length - 1];
  const highest = counts.reduce((most, count) => (count.population > most.population ? count : most), first);

  // Every column has the room of a decade, or half of it on either side of its year.
  const decades = (latest.year - first.year) / DECADE + 1;

  // A label beside another would touch it, so the latest count's comes before the highest one's.
  const labeled = [latest, highest, first].filter(
    (count, index, all) => !all.slice(0, index).some((other) => Math.abs(other.year - count.year) <= DECADE),
  );

  return (
    <figure className="population-chart">
      <div className="population-columns" role="list" aria-label={label}>
        {counts.map((count) => {
          const value = count.population.toLocaleString('en-US');
          const style = {
            '--position': ((count.year - first.year) / DECADE + 0.5) / decades,
            '--height': count.population / highest.population,
            '--slot': 1 / decades,
          } as CSSProperties;

          return (
            <div
              key={count.year}
              className={count.kind === 'estimate' ? 'population-column is-estimate' : 'population-column'}
              style={style}
              role="listitem"
              tabIndex={0}
              aria-label={`${describeCount(count)}: ${value}`}
              {...tooltip.handlersFor({
                value,
                name: describeCount(count),
                details: count.note ? [count.note] : [],
              })}
            >
              <span className="population-bar">
                {labeled.includes(count) && <span className="population-value">{value}</span>}
              </span>
              {hasYearLabel(count) && <span className="population-year">{count.year}</span>}
            </div>
          );
        })}
      </div>

      <DataTable
        caption={label}
        headers={['', 'Residents', 'Note']}
        rows={counts.map((count) => [describeCount(count), count.population.toLocaleString('en-US'), count.note ?? ''])}
      />

      {tooltip.element}
    </figure>
  );
}
