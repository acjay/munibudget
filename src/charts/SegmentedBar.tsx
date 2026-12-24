/**
 * A segmented bar: one whole, such as a tax bill, split into its parts, each a block as wide as its
 * share. Each block prints its share inside when the share fits, and a legend below names the parts
 * in the same order. Hovering or focusing a block shows its amount, share and description. A table
 * view below the legend lists every value.
 *
 * Colors are the categorical slots in a fixed order, by the part's position in the list, so a part
 * keeps its color for as long as the list keeps its order.
 */

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { formatPercent } from '../budget/labels.ts';
import { DataTable } from './DataTable.tsx';
import { useTooltip } from './tooltip.tsx';
import type { ChartPart } from './types.ts';

/** How many categorical color slots the stylesheet defines (`--series-1` and on). */
const SERIES_SLOT_COUNT = 5;

/** The slots whose color is light enough to need dark text inside it (slot 4, yellow). */
const DARK_TEXT_SLOTS = new Set([4]);

/**
 * The width a block needs for its share label to fit with padding, in pixels. A label such as
 * "57%" in the bar's 13px type is about 30px wide; this leaves 8px of padding on each side.
 */
const MIN_LABELED_BLOCK_WIDTH = 46;

type SegmentedBarProps = {
  /** What the whole is, for screen readers, e.g. "The average home's tax bill". */
  label: string;
  parts: ChartPart[];
  formatAmount: (amount: number) => string;

  /** Extra lines for a part's tooltip, e.g. what it comes to per home. */
  extraDetails?: (part: ChartPart) => string[];
};

/** The color slot for the part at a position in the list, counted from 1. */
function slotFor(index: number): number {
  return (index % SERIES_SLOT_COUNT) + 1;
}

export function SegmentedBar({ label, parts, formatAmount, extraDetails }: SegmentedBarProps): ReactElement {
  const barRef = useRef<HTMLDivElement>(null);
  const [barWidth, setBarWidth] = useState(0);
  const tooltip = useTooltip();
  const total = parts.reduce((sum, part) => sum + part.amount, 0);

  // Measure the bar, so a block prints its share only where the label fits.
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) {
      return;
    }

    const observer = new ResizeObserver(([entry]) => setBarWidth(entry.contentRect.width));
    observer.observe(bar);

    return () => observer.disconnect();
  }, []);

  const visibleParts = parts.filter((part) => part.amount > 0);

  return (
    <figure className="segmented">
      <div className="segmented-bar" ref={barRef} role="list" aria-label={label}>
        {visibleParts.map((part) => {
          const index = parts.indexOf(part);
          const slot = slotFor(index);
          const share = part.amount / total;
          const hasRoomForLabel = share * barWidth >= MIN_LABELED_BLOCK_WIDTH;
          const style = { flexGrow: part.amount, '--block-color': `var(--series-${slot})` } as CSSProperties;

          return (
            <div
              key={part.key}
              className={DARK_TEXT_SLOTS.has(slot) ? 'segmented-block has-dark-text' : 'segmented-block'}
              style={style}
              role="listitem"
              tabIndex={0}
              aria-label={`${part.name}: ${formatAmount(part.amount)}, ${formatPercent(share)}`}
              {...tooltip.handlersFor({
                value: formatAmount(part.amount),
                name: `${part.name}, ${formatPercent(share)}`,
                details: [part.description, ...(extraDetails?.(part) ?? [])],
              })}
            >
              {hasRoomForLabel && formatPercent(share)}
            </div>
          );
        })}
      </div>

      <ul className="legend">
        {parts.map((part, index) => (
          <li key={part.key}>
            <span className="legend-swatch" style={{ background: `var(--series-${slotFor(index)})` }} />
            {part.name}
          </li>
        ))}
      </ul>

      <DataTable
        caption={label}
        headers={['', 'Amount', 'Share']}
        rows={parts.map((part) => [part.name, formatAmount(part.amount), formatPercent(part.amount / total)])}
      />

      {tooltip.element}
    </figure>
  );
}
