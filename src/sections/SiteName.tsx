/** The site's name with its "beta" tag, as a link to the home page if it is given one. */

import type { ReactElement } from 'react';

import type { PageLink } from '../pageLink.ts';

export function SiteName({ homeLink }: { homeLink?: PageLink }): ReactElement {
  return (
    <>
      {homeLink ? <a {...homeLink}>munibudget</a> : 'munibudget'} <span className="beta-tag">beta</span>
    </>
  );
}
