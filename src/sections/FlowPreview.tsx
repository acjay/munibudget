/**
 * The flow diagram section, shown as a preview with made-up numbers: all of a town's local
 * government money per resident, from where it comes from to what it pays for, with the share paid
 * by residential property tax above it.
 *
 * It needs the levy split, the town's budget by category and the school district's budget, which are
 * not collected yet for any town. Until they are, it draws the mock data, inside a frame that says
 * so, so that the design can be reviewed without passing off made-up numbers as a town's own.
 */

import { useId, useState, type ReactElement } from 'react';

import { buildFlowGraph } from '../budget/flows.ts';
import { formatMoney, formatPercent } from '../budget/labels.ts';
import { FlowDiagram } from '../charts/FlowDiagram.tsx';
import type { TownYear } from '../data/types.ts';

type FlowPreviewProps = {
  /** The made-up town year to draw. */
  town: TownYear;

  /** The name of the real town the made-up figures are shaped like, for the frame's note. */
  shapedLike: string;
};

export function FlowPreview({ town, shapedLike }: FlowPreviewProps): ReactElement {
  const residentialToggleId = useId();
  const [shouldHighlightResidential, setShouldHighlightResidential] = useState(true);
  const flows = buildFlowGraph(town);
  const residentialPerResident = flows.homesTaxPerResident + flows.apartmentsTaxPerResident;

  return (
    <section className="preview-section">
      <p className="mock-banner" role="note">
        <strong>Preview with made-up numbers.</strong> This diagram needs the levy split, the town’s budget by category
        and the school budget, which are not collected yet. Its numbers are shaped roughly like {shapedLike}’s, but they
        are not {shapedLike}’s.
      </p>

      <h2>Where the money comes from, and where it goes</h2>
      <p className="hero-label">Spent by local government each year, per resident</p>
      <p className="hero">{formatMoney(flows.totalPerResident)}</p>
      <p className="lede">
        Everything the schools, town, county share, library and open space take in and spend, divided by the town’s
        residents. Point at a band or a box to follow it.
      </p>

      <div className="share-callout">
        <div className="share-callout-main">
          <p className="share-label">Paid by residential property tax</p>
          <p className="share-value">{formatPercent(residentialPerResident / flows.totalPerResident)}</p>
        </div>
        <div>
          <p className="share-label">Homes</p>
          <p className="share-value">{formatPercent(flows.homesTaxPerResident / flows.totalPerResident)}</p>
        </div>
        <div>
          <p className="share-label">Apartments</p>
          <p className="share-value">{formatPercent(flows.apartmentsTaxPerResident / flows.totalPerResident)}</p>
        </div>
        <div>
          <p className="share-label">Everything else</p>
          <p className="share-value">{formatPercent(1 - residentialPerResident / flows.totalPerResident)}</p>
        </div>
      </div>
      <p className="note share-note">
        Residential property tax is the tax on homes and apartment buildings: {formatMoney(residentialPerResident)} per
        resident. Apartment owners pay it, and some of it reaches tenants through rent. Everything else is tax on
        businesses and other property, state and federal aid, grants, fees and the rest.
      </p>

      <div className="toggle">
        <input
          id={residentialToggleId}
          type="checkbox"
          checked={shouldHighlightResidential}
          onChange={(event) => setShouldHighlightResidential(event.target.checked)}
        />
        <label htmlFor={residentialToggleId}>Highlight residential property tax</label>
      </div>
      <FlowDiagram
        graph={flows}
        label="Local government money per resident, with made-up numbers"
        shouldHighlightResidential={shouldHighlightResidential}
      />
    </section>
  );
}
