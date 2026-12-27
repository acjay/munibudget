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

        {/* Placeholder text, until the project's description is written. */}
        <p className="lede opening">
          Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore
          magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo
          consequat.
        </p>
        <p className="lede opening">
          Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.
          Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.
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
