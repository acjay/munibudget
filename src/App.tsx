/**
 * The site: a home page, which says what the project is and has the town picker (see `HomePage`), and the pages about a
 * town (see `TownPage`). This component keeps the towns that the reader chose, and which page is showing.
 *
 * ## Which page the site opens on
 *
 * - An address that names a town opens that town.
 * - The site's root opens the towns that the reader saw last, which the browser remembers (see `rememberedTowns.ts`).
 * - The root opens the home page on a first visit, and after the reader goes back there with the site's name, until they
 *   open a town again.
 */

import { useEffect, useState, type MouseEvent, type ReactElement } from 'react';
import { flushSync } from 'react-dom';

import { DEFAULT_COST_VIEW } from './costView.ts';
import { TOWNS } from './data/towns.ts';
import { showDisclaimer } from './disclaimer.ts';
import { HomePage } from './HomePage.tsx';
import { isModifiedClick } from './isModifiedClick.ts';
import type { PageLink } from './pageLink.ts';
import { readRememberedTowns, rememberTowns } from './rememberedTowns.ts';
import {
  ALWAYS_HOME_ADDRESS,
  DISCLAIMER_ADDRESS,
  HOME_ADDRESS,
  isAlwaysHome,
  townAddressFrom,
  townAddressOf,
  type TownAddress,
} from './siteAddress.ts';
import { TownPage } from './TownPage.tsx';
import { withFocal, type TownSelection } from './townSelection.ts';

/** What the site is showing. The home page has no selection until the reader chooses a town. */
type SiteState = { page: 'home'; selection: TownSelection | null } | ({ page: 'town' } & TownAddress);

/** What to show when the site opens. */
function openingState(): SiteState {
  const remembered = readRememberedTowns();
  const selection = remembered?.selection ?? null;
  if (isAlwaysHome(window.location.pathname)) {
    return { page: 'home', selection };
  }

  const named = townAddressFrom(window.location.search);
  if (named) {
    return { page: 'town', ...named };
  }

  return remembered && !remembered.isAtHome
    ? { page: 'town', selection: remembered.selection, view: 'overview', costView: DEFAULT_COST_VIEW }
    : { page: 'home', selection };
}

/** The address of what the site is showing. */
function addressOf(state: SiteState): string {
  return state.page === 'home' ? HOME_ADDRESS : townAddressOf(state);
}

function App(): ReactElement {
  const [state, setState] = useState(openingState);

  // Keep the address and the remembered towns in step with what is showing.
  useEffect(() => {
    window.history.replaceState(null, '', addressOf(state));
    if (state.selection) {
      rememberTowns({ selection: state.selection, isAtHome: state.page === 'home' });
    }
  }, [state]);

  // Back and Forward move between the towns and pages that links led to.
  useEffect(() => {
    function handlePopState(): void {
      const named = townAddressFrom(window.location.search);
      setState((current) => (named ? { page: 'town', ...named } : { page: 'home', selection: current.selection }));
    }

    window.addEventListener('popstate', handlePopState);

    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  /** Shows another page, as a new entry in the browser's history. */
  function goTo(next: SiteState): void {
    window.history.pushState(null, '', addressOf(next));
    setState(next);
  }

  /** A link to another page of the site, which opens from its top. */
  function linkTo(next: SiteState): PageLink {
    return {
      href: next.page === 'home' ? ALWAYS_HOME_ADDRESS : addressOf(next),
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        if (isModifiedClick(event)) {
          return;
        }

        event.preventDefault();
        goTo(next);
        window.scrollTo({ top: 0, behavior: 'instant' });
      },
    };
  }

  /** The link to the disclaimer. From a page about a town, it opens the home page first. */
  const disclaimerLink: PageLink = {
    href: DISCLAIMER_ADDRESS,
    onClick: (event) => {
      if (isModifiedClick(event)) {
        return;
      }

      event.preventDefault();
      if (state.page !== 'home') {
        // Draw the home page now, so that the disclaimer is there to scroll to.
        flushSync(() => goTo({ page: 'home', selection: state.selection }));
      }

      showDisclaimer();
    },
  };

  if (state.page === 'home') {
    const { selection } = state;

    return (
      <HomePage
        selection={selection}
        townLink={selection && linkTo({ page: 'town', selection, view: 'overview', costView: DEFAULT_COST_VIEW })}
        disclaimerLink={disclaimerLink}
        onView={(key) => {
          const town = TOWNS.find((candidate) => candidate.key === key);
          if (town) {
            setState({ page: 'home', selection: withFocal(selection, town) });
          }
        }}
        onChangeCompared={(comparedKeys) =>
          selection && setState({ page: 'home', selection: { ...selection, comparedKeys } })
        }
      />
    );
  }

  return (
    <TownPage
      address={state}
      homeLink={linkTo({ page: 'home', selection: state.selection })}
      disclaimerLink={disclaimerLink}
      onSelect={(selection) => setState({ ...state, selection })}
      onChangeCostView={(costView) => setState({ ...state, costView })}
      onVisit={(address) => goTo({ page: 'town', ...address })}
    />
  );
}

export default App;
