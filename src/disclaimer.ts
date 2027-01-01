/** The place of the disclaimer on the home page, and the function that takes the reader to it. */

/** The HTML ID of the disclaimer's heading, which links to it name after a `#`. */
export const DISCLAIMER_ID = 'disclaimer';

/**
 * Scrolls the page to the disclaimer, and moves keyboard focus to its heading, so that a screen reader reads on from
 * there. Does nothing if the page does not show the disclaimer.
 */
export function showDisclaimer(): void {
  const heading = document.getElementById(DISCLAIMER_ID);
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView({ block: 'start', behavior: 'instant' });
}
