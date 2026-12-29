/**
 * The tooltip that charts show over a mark when the pointer is on it or the mark has keyboard
 * focus. Every value it shows is also in the chart's table view, so it never hides information.
 *
 * `useTooltip` gives a chart the tooltip element to render, and a function that returns the event
 * handlers for one mark.
 */

import { useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';

/** What a tooltip says about one mark: its value first, then its name and any details. */
export type TooltipContent = {
  value: string;
  name: string;
  details: string[];
};

/** The tooltip's content and where it is shown, in viewport pixels. */
type TooltipState = TooltipContent & { left: number; top: number };

/** The event handlers that show a mark's tooltip on hover and on focus. */
export type TooltipHandlers = {
  onPointerMove: (event: PointerEvent<Element>) => void;
  onPointerLeave: () => void;
  onFocus: (event: FocusEvent<Element>) => void;
  onBlur: () => void;
};

/** What `useTooltip` returns: the element to render, and a way to attach a mark to it. */
export type Tooltip = {
  element: ReactNode;

  /** Hides the tooltip, for a click that shows something in its place. */
  hide: () => void;

  /**
   * The handlers for one mark. For a mark that `isSelectable` (one that opens the metric drawer when
   * tapped), a touch or a tap's focus shows no tooltip, since the drawer shows the same and more; a
   * mouse pointer and keyboard focus still do.
   */
  handlersFor: (content: TooltipContent, options?: { isSelectable?: boolean }) => TooltipHandlers;
};

/** How far the tooltip sits from the pointer, in pixels, so it does not cover the mark. */
const POINTER_OFFSET = 14;

/** A hook that manages one chart's tooltip. */
export function useTooltip(): Tooltip {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  function handlersFor(content: TooltipContent, { isSelectable = false } = {}): TooltipHandlers {
    return {
      onPointerMove: (event) => {
        if (isSelectable && event.pointerType === 'touch') {
          return;
        }

        setTooltip({ ...content, left: event.clientX + POINTER_OFFSET, top: event.clientY + POINTER_OFFSET });
      },
      onPointerLeave: () => setTooltip(null),
      onFocus: (event) => {
        if (isSelectable && !event.currentTarget.matches(':focus-visible')) {
          return;
        }

        const bounds = event.currentTarget.getBoundingClientRect();
        setTooltip({ ...content, left: bounds.left, top: bounds.bottom + POINTER_OFFSET / 2 });
      },
      onBlur: () => setTooltip(null),
    };
  }

  const element = tooltip && (
    <div className="tooltip" role="presentation" style={{ left: tooltip.left, top: tooltip.top }}>
      <div className="tooltip-value">{tooltip.value}</div>
      <div className="tooltip-name">{tooltip.name}</div>
      {tooltip.details.map((detail) => (
        <div className="tooltip-detail" key={detail}>
          {detail}
        </div>
      ))}
    </div>
  );

  return { element, hide: () => setTooltip(null), handlersFor };
}
