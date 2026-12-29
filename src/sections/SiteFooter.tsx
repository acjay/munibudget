/** The foot of every page: who made the site, and where its code is, which is open source (see `LICENSE`). */

import type { ReactElement } from 'react';

/** The year that the site's copyright starts. */
const COPYRIGHT_YEAR = 2026;

export function SiteFooter(): ReactElement {
  return (
    <footer className="site-footer">
      <p>
        © {COPYRIGHT_YEAR} <a href="https://acjay.com">Alan Johnson</a>.{' '}
        <a href="https://github.com/acjay/munibudget">The site’s code</a> is open source, under the MIT License.
      </p>
    </footer>
  );
}
