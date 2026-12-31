/**
 * The foot of every page: a link to the disclaimer about the figures, who made the site, and where its code is, which is
 * open source (see `LICENSE`).
 */

import type { ReactElement } from 'react';

import type { PageLink } from '../pageLink.ts';

/** The year that the site's copyright starts. */
const COPYRIGHT_YEAR = 2026;

/** Takes the link to the disclaimer on the home page (see `Disclaimer`). */
export function SiteFooter({ disclaimerLink }: { disclaimerLink: PageLink }): ReactElement {
  return (
    <footer className="site-footer">
      <p>
        The figures on this site may contain errors. <a {...disclaimerLink}>Read the disclaimer</a>.
      </p>
      <p>
        © {COPYRIGHT_YEAR} <a href="https://acjay.com">Alan Johnson</a>.{' '}
        <a href="https://github.com/acjay/munibudget">The site’s code</a> is open source, under the MIT License.
      </p>
    </footer>
  );
}
