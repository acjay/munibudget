/**
 * Stacked bars: one bar for each town, split into the same parts, to compare towns at a glance. The bars are drawn to
 * one scale, or each is stretched to the full width to compare shares instead of amounts.
 *
 * Each bar has its town's name and total above it, and its parts' values below it, each beside its color, so
 * no value depends on telling colors apart or on hovering. A table view below lists them all.
 */

import type { ReactElement, ReactNode } from 'react';

import { formatPercent } from '../budget/labels.ts';
import { DataTable } from './DataTable.tsx';
import { useTooltip } from './tooltip.tsx';
import type { ChartPart } from './types.ts';

/** A part of every bar, with its color, a CSS value. */
export type StackedPart = Omit<ChartPart, 'amount'> & { color: string };

/** One bar. */
export type StackedRow = {
  key: string;

  /** The bar's name as text, for the table, and as it is shown, which can be a link. */
  name: string;
  heading: ReactNode;

  /** Whether the bar is the one that the page is about, whose name is bold. */
  isFocal: boolean;

  /** The bar's total as text, e.g. "at least $5,619". */
  totalText: string;

  /** The amount of each part, by its key. A part that is missing or zero is not drawn. */
  amounts: Record<string, number>;
};

type StackedBarsProps = {
  /** What the bars show, for the table's caption. */
  label: string;
  parts: StackedPart[];
  rows: StackedRow[];
  formatAmount: (amount: number) => string;

  /** Whether to show each part's share of its bar, with every bar at full width, rather than its amount. */
  shouldShowShares: boolean;
};

/** A bar's total, from its parts. */
function totalOf(row: StackedRow, parts: StackedPart[]): number {
  return parts.reduce((sum, part) => sum + (row.amounts[part.key] ?? 0), 0);
}

export function StackedBars({ label, parts, rows, formatAmount, shouldShowShares }: StackedBarsProps): ReactElement {
  const tooltip = useTooltip();
  const usedParts = parts.filter((part) => rows.some((row) => (row.amounts[part.key] ?? 0) > 0));
  const largestTotal = Math.max(...rows.map((row) => totalOf(row, parts)));

  return (
    <figure className="stacked">
      <ul className="legend">
        {usedParts.map((part) => (
          <li key={part.key}>
            <span className="legend-swatch" style={{ background: part.color }} />
            {part.name}
          </li>
        ))}
      </ul>

      <ul className="stacked-rows">
        {rows.map((row) => {
          const total = totalOf(row, parts);
          const scaleMax = shouldShowShares ? total : largestTotal;
          const drawnParts = usedParts.filter((part) => (row.amounts[part.key] ?? 0) > 0);
          const valueOf = (part: StackedPart): string =>
            shouldShowShares ? formatPercent(row.amounts[part.key] / total) : formatAmount(row.amounts[part.key]);

          return (
            <li key={row.key} className={row.isFocal ? 'stacked-row is-focal' : 'stacked-row'}>
              <div className="stacked-heading">
                <span>{row.heading}</span>
                <span>{row.totalText}</span>
              </div>
              <div className="stacked-bar" aria-hidden="true" style={{ width: `${(total / scaleMax) * 100}%` }}>
                {drawnParts.map((part) => (
                  <span
                    key={part.key}
                    style={{ flexGrow: row.amounts[part.key], background: part.color }}
                    {...tooltip.handlersFor({
                      value: formatAmount(row.amounts[part.key]),
                      name: `${part.name}, ${formatPercent(row.amounts[part.key] / total)} in ${row.name}`,
                      details: [part.description],
                    })}
                  />
                ))}
              </div>
              <ul className="stacked-values">
                {drawnParts.map((part) => (
                  <li key={part.key}>
                    <span className="legend-swatch" style={{ background: part.color }} />
                    <span className="visually-hidden">{part.name}: </span>
                    {valueOf(part)}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>

      <DataTable
        caption={label}
        headers={['', ...usedParts.map((part) => part.name), 'Total']}
        rows={rows.map((row) => [
          row.name,
          ...usedParts.map((part) => {
            const amount = row.amounts[part.key] ?? 0;

            return shouldShowShares ? formatPercent(amount / totalOf(row, parts)) : formatAmount(amount);
          }),
          row.totalText,
        ])}
      />

      {tooltip.element}
    </figure>
  );
}
