/**
 * The disclaimer about the site's figures, shown in the home page's project information: how they are made, that they
 * can be wrong, and where to report a mistake. Every page's footer links to it (see `SiteFooter`).
 */

import type { ReactElement } from 'react';

import { DISCLAIMER_ID } from '../disclaimer.ts';

/** The page for writing to the site's author. */
const CONTACT_ADDRESS = 'https://acjay.com/contact/';

export function Disclaimer(): ReactElement {
  return (
    <div className="disclaimer">
      <h3 id={DISCLAIMER_ID} tabIndex={-1}>
        Disclaimer
      </h3>
      <p>
        The figures on this site come from automated processing, including by AI tools, of publicly available budget
        files and other public records. <strong>Errors are possible.</strong> Figures may be misread, incomplete, out of
        date, or placed in the wrong category.
      </p>
      <p>
        <strong>Refer to the original files before relying on any of this information.</strong> The pages about each
        town name their sources, and link to them where possible.
      </p>
      <p>
        This site is not an official publication of any town, school district, county, or state agency. It is provided
        as is, for general information only, without any warranty. It is not financial, tax, or legal advice.
      </p>
      <p>
        If something looks wrong, please <a href={CONTACT_ADDRESS}>report it through the contact page</a>, with the town
        and the figure.
      </p>
    </div>
  );
}
