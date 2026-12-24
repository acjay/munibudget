/**
 * A list of horizontal bars, one per category, each labeled on the left and with its amount at its
 * tip. Bars grow from a shared left edge. Two lists given the same `scaleMax` can be compared bar
 * for bar, such as a budget's revenues beside its spending. Hovering or focusing a bar shows its
 * amount and description; a table view below lists every value.
 */

import type { KeyboardEvent, ReactElement } from 'react';

import { DataTable } from './DataTable.tsx';
import { useTooltip } from './tooltip.tsx';
import type { ChartPart } from './types.ts';

type BarListProps = {
  /** What the list shows, for its table and for screen readers. */
  label: string;
  rows: ChartPart[];

  /** The amount a full-width bar stands for. */
  scaleMax: number;
  formatAmount: (amount: number) => string;

  /** Extra lines for a row's tooltip, e.g. what it comes to per home. */
  extraDetails?: (row: ChartPart) => string[];

  /**
   * Called when a row is tapped, clicked, or chosen with Enter or Space, with the row's key and its
   * element. Without it, rows are not selectable.
   */
  onSelectRow?: (key: string, element: HTMLElement) => void;

  /** The key of the row shown as selected, if any. */
  selectedKey?: string | null;
};

export function BarList({
  label,
  rows,
  scaleMax,
  formatAmount,
  extraDetails,
  onSelectRow,
  selectedKey = null,
}: BarListProps): ReactElement {
  const tooltip = useTooltip();

  /** Chooses a row with Enter or Space, as a button does. */
  function handleRowKeyDown(event: KeyboardEvent<HTMLLIElement>, key: string): void {
    if (onSelectRow && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      onSelectRow(key, event.currentTarget);
    }
  }

  return (
    <figure className="bar-list">
      <ul aria-label={label}>
        {rows.map((row) => (
          <li
            key={row.key}
            className={[
              'bar-row',
              onSelectRow ? 'is-selectable' : '',
              selectedKey === row.key ? 'is-selected' : '',
            ].join(' ')}
            tabIndex={0}
            role={onSelectRow ? 'button' : undefined}
            aria-pressed={onSelectRow ? selectedKey === row.key : undefined}
            onClick={onSelectRow ? (event) => onSelectRow(row.key, event.currentTarget) : undefined}
            onKeyDown={(event) => handleRowKeyDown(event, row.key)}
            aria-label={`${row.name}: ${formatAmount(row.amount)}`}
            {...tooltip.handlersFor(
              {
                value: formatAmount(row.amount),
                name: row.name,
                details: [row.description, ...(extraDetails?.(row) ?? [])],
              },
              { isSelectable: onSelectRow !== undefined },
            )}
          >
            <span className="bar-name">{row.name}</span>
            <span className="bar-track">
              <span
                className="bar"
                style={{ width: `calc((100% - var(--bar-value-room)) * ${row.amount / scaleMax})` }}
              />
              <span className="bar-value">{formatAmount(row.amount)}</span>
            </span>
          </li>
        ))}
      </ul>

      <DataTable
        caption={label}
        headers={['', 'Amount']}
        rows={rows.map((row) => [row.name, formatAmount(row.amount)])}
      />

      {tooltip.element}
    </figure>
  );
}
