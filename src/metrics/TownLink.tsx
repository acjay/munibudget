/** A compared town's name, as a link that switches the page to that town and keeps the same towns in the comparison. */

import type { MouseEvent, ReactElement } from 'react';

import type { TownFacts } from '../data/townFacts.ts';
import { isModifiedClick } from '../isModifiedClick.ts';
import { useMetrics } from './metricContext.ts';

type TownLinkProps = { town: TownFacts };

export function TownLink({ town }: TownLinkProps): ReactElement {
  const { focal, addressOfCompared, visitCompared } = useMetrics();
  if (town === focal) {
    return <>{town.place}</>;
  }

  /** Switches the page without loading it again. */
  function handleClick(event: MouseEvent<HTMLAnchorElement>): void {
    if (isModifiedClick(event)) {
      return;
    }

    event.preventDefault();
    visitCompared(town);
  }

  return (
    <a className="metric-compare-link" href={addressOfCompared(town)} onClick={handleClick}>
      {town.place}
    </a>
  );
}
