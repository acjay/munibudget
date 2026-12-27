/**
 * The About page, at `/about`: what the project is, and how many of the state's municipalities it covers so far.
 * The count comes from the data built into the site, so it grows as towns are added.
 */

import { useEffect, type ReactElement } from 'react';

import municipalitiesJson from './data/municipalities.json';
import { parseDirectory } from './data/municipalityDirectory.ts';
import { TOWNS } from './data/towns.ts';

/** How many municipalities New Jersey has. */
const MUNICIPALITY_COUNT = parseDirectory(municipalitiesJson).length;

export function AboutPage(): ReactElement {
  useEffect(() => {
    document.title = 'About: munibudget';
  }, []);

  return (
    <main className="viz-root">
      <header>
        <div className="header-row">
          <p className="site-name">
            <a href="/">munibudget</a>
          </p>
        </div>
        <h1>About</h1>
        <p className="lede opening">
          Munibudget is a project to present the finances of New Jersey towns in a way that regular people can
          understand. The goal is to make it easy to see where the funding for our local services comes from, how it is
          spent, and how New Jersey towns compare.
        </p>
      </header>

      <section>
        <h2>Project information</h2>
        <p className="lede">
          Currently presenting <strong>{TOWNS.length}</strong> out of {MUNICIPALITY_COUNT} municipalities.
        </p>
      </section>
    </main>
  );
}
