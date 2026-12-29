/**
 * Stacked bars: one bar for each town, split into the same parts, to compare towns at a glance. The bars are drawn to
 * one scale, or each is stretched to the full width to compare shares instead of amounts.
 *
 * Each bar has its town's name and total above it, and its parts' values below it, each beside its color, so
 * no value depends on telling colors apart or on hovering. A table view below lists them all.
 *
 * Each part of each bar can be opened, from its value or from the bar itself, which shows its details below that bar.
 * One part is open at a time, and the rest of its bar fades.
 */

import { useId, type CSSProperties, type ReactElement, type ReactNode } from 'react';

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

  /** The bar's total as it is shown, which can be a button. */
  total: ReactNode;

  /** The bar's total as text, for the table, e.g. "at least $5,619", or why it has none, in which case no bar is drawn. */
  totalText: string;

  /** The amount of each part, by its key. A part that is missing or zero is not drawn. */
  amounts: Record<string, number>;
};

/** The part that is open: the keys of its bar and of the part. */
export type OpenPart = { row: string; part: string };

type StackedBarsProps = {
  /** What the bars show, for the table's caption. */
  label: string;
  parts: StackedPart[];
  rows: StackedRow[];
  formatAmount: (amount: number) => string;

  /** Whether to show each part's share of its bar, with every bar at full width, rather than its amount. */
  shouldShowShares: boolean;

  /** The part whose details are shown, or null for none. */
  openPart: OpenPart | null;

  /** Called with the part to open, or null to close the one that is open. */
  onOpenPart: (part: OpenPart | null) => void;

  /** The details of the open part, to show below its bar. */
  details: ReactNode;
};

/** A bar's total, from its parts. */
function totalOf(row: StackedRow, parts: StackedPart[]): number {
  return parts.reduce((sum, part) => sum + (row.amounts[part.key] ?? 0), 0);
}

export function StackedBars({
  label,
  parts,
  rows,
  formatAmount,
  shouldShowShares,
  openPart,
  onOpenPart,
  details,
}: StackedBarsProps): ReactElement {
  const detailsId = useId();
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

          const openKey = openPart?.row === row.key ? openPart.part : null;

          /** Opens a part's details, or closes them if they are open. */
          const togglePart = (key: string): void => onOpenPart(openKey === key ? null : { row: row.key, part: key });

          return (
            <li key={row.key} className={row.isFocal ? 'stacked-row is-focal' : 'stacked-row'}>
              <div className="stacked-heading">
                <span>{row.heading}</span>
                <span>{row.total}</span>
              </div>
              {total > 0 && (
                <div
                  className="stacked-bar"
                  aria-hidden="true"
                  style={{ width: `${scaleMax > 0 ? (total / scaleMax) * 100 : 0}%` }}
                >
                  {drawnParts.map((part) => (
                    <span
                      key={part.key}
                      className={openKey !== null && openKey !== part.key ? 'is-faded' : undefined}
                      onClick={() => {
                        tooltip.hide();
                        togglePart(part.key);
                      }}
                      style={{ flexGrow: row.amounts[part.key], background: part.color }}
                      {...tooltip.handlersFor(
                        {
                          value: formatAmount(row.amounts[part.key]),
                          name: `${part.name}, ${formatPercent(row.amounts[part.key] / total)} in ${row.name}`,
                          details: [part.description, 'Click to see what is in it.'],
                        },
                        { isSelectable: true },
                      )}
                    />
                  ))}
                </div>
              )}
              <ul className="stacked-values">
                {drawnParts.map((part) => (
                  <li key={part.key}>
                    <button
                      type="button"
                      aria-expanded={openKey === part.key}
                      aria-controls={openKey === part.key ? detailsId : undefined}
                      onClick={() => togglePart(part.key)}
                    >
                      <span className="legend-swatch" style={{ background: part.color }} />
                      <span className="visually-hidden">
                        {part.name} in {row.name}:{' '}
                      </span>
                      <span className="stacked-value">{valueOf(part)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {openKey !== null && (
                <div
                  id={detailsId}
                  className="stacked-details"
                  style={{ '--part-color': parts.find((part) => part.key === openKey)?.color } as CSSProperties}
                >
                  {details}
                </div>
              )}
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
            const total = totalOf(row, parts);
            if (total === 0) {
              return '–';
            }

            return shouldShowShares ? formatPercent(amount / total) : formatAmount(amount);
          }),
          row.totalText,
        ])}
      />

      {tooltip.element}
    </figure>
  );
}
