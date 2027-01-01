/**
 * The home page: what the project is, the town picker (see `TownPicker`), for choosing the town to look at and the towns
 * to compare it with, and how many of the state's municipalities the site covers so far. The count comes from the data
 * built into the site, so it grows as towns are added. The project information ends with the disclaimer.
 */

import { useEffect, type ReactElement } from 'react';

import municipalitiesJson from './data/municipalities.json';
import { parseDirectory } from './data/municipalityDirectory.ts';
import { TOWNS } from './data/towns.ts';
import { DISCLAIMER_ID, showDisclaimer } from './disclaimer.ts';
import type { PageLink } from './pageLink.ts';
import { Disclaimer } from './sections/Disclaimer.tsx';
import { SiteFooter } from './sections/SiteFooter.tsx';
import { SiteName } from './sections/SiteName.tsx';
import { TownPicker } from './sections/TownPicker.tsx';
import type { TownSelection } from './townSelection.ts';

/** How many municipalities New Jersey has. */
const MUNICIPALITY_COUNT = parseDirectory(municipalitiesJson).length;

type HomePageProps = {
  /** The towns that the reader has chosen, or null before they choose one. */
  selection: TownSelection | null;

  /** The link to the page about the chosen town, or null before the reader chooses one. */
  townLink: PageLink | null;

  /** The link to the disclaimer on this page. */
  disclaimerLink: PageLink;

  /** Called with a town's key when the reader chooses it to look at. */
  onView: (key: string) => void;

  /** Called with the new compared towns' keys when the reader changes the comparison. */
  onChangeCompared: (comparedKeys: string[]) => void;
};

export function HomePage({
  selection,
  townLink,
  disclaimerLink,
  onView,
  onChangeCompared,
}: HomePageProps): ReactElement {
  useEffect(() => {
    document.title = 'munibudget: New Jersey town finances';
  }, []);

  // A link to the disclaimer that opens the site, such as in a new tab: the browser looks for the heading before React
  // has drawn it, so scroll there now.
  useEffect(() => {
    if (window.location.hash === `#${DISCLAIMER_ID}`) {
      showDisclaimer();
    }
  }, []);

  return (
    <main className="viz-root">
      <header>
        <h1>
          <SiteName />
        </h1>
        <p className="lede opening">
          Munibudget is a project to present the finances of New Jersey towns in a way that regular people can
          understand. The goal is to make it easy to see where the funding for our local services comes from, how it is
          spent, and how New Jersey towns compare.
        </p>
      </header>

      <section className="home-picker">
        <h2>Pick a town to look at, and towns to compare it with</h2>
        <TownPicker towns={TOWNS} selection={selection} onView={onView} onChangeCompared={onChangeCompared} />
        <div className="chooser-footer">
          {selection && townLink ? (
            <a className="chooser-done" {...townLink}>
              See {selection.focal.place}’s finances
            </a>
          ) : (
            <p className="home-picker-prompt">Pick a town to get started.</p>
          )}
        </div>
      </section>

      <section>
        <h2>Project information</h2>
        <p className="lede">
          Currently presenting <strong>{TOWNS.length}</strong> out of {MUNICIPALITY_COUNT} municipalities.
        </p>
        <Disclaimer />
      </section>

      <SiteFooter disclaimerLink={disclaimerLink} />
    </main>
  );
}
