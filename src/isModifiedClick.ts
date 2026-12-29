import type { MouseEvent } from 'react';

/**
 * Whether a click on a link asks for a new tab or window, or to save the page. The browser then follows the link
 * itself, rather than the page switching what it shows.
 */
export function isModifiedClick(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}
