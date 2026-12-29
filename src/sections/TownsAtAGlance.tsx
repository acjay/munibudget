/**
 * The overview's introduction to the towns: how many people live in the focal town and each compared town, on how much
 * land, how densely, and what a typical household earns. Drawings of the towns to one scale (see `TownShapes`) show
 * the first three at once, and a table gives all four as numbers, with a bar for each.
 */

import { useMemo, type ReactElement } from 'react';

import { TownShapes } from '../charts/TownShapes.tsx';
import type { TownFacts } from '../data/townFacts.ts';
import { useTownMap } from '../data/useTownMap.ts';
import { CHARACTERISTICS, rankPhrase, type Characteristic } from '../metrics/characteristics.ts';
import { useMetrics } from '../metrics/metricContext.ts';
import { formatReading, metricFor, readMetric, type MetricReading } from '../metrics/metrics.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { TownLink } from '../metrics/TownLink.tsx';
import { NAME_LIST_FORMAT } from '../nameList.ts';
import { SourceLine } from './notes.tsx';

/** Land areas in the table, whose heading has the unit. */
const AREA_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

/** A characteristic's value as the table shows it. */
function textOf(id: Characteristic['id'], reading: MetricReading): string {
  return id === 'landArea' ? AREA_FORMAT.format(reading.value) : formatReading(metricFor(id), reading);
}

type TownsAtAGlanceProps = { facts: TownFacts };

export function TownsAtAGlance({ facts }: TownsAtAGlanceProps): ReactElement {
  const { compared } = useMetrics();
  const mapState = useTownMap();
  const towns = useMemo(() => [facts, ...compared], [facts, compared]);
  const ranks = CHARACTERISTICS.flatMap((characteristic) => rankPhrase(characteristic, facts, compared) ?? []);
  const readings = CHARACTERISTICS.flatMap(({ id }) => readMetric(id, facts) ?? []);

  return (
    <section>
      <h2>{compared.length > 0 ? 'The towns at a glance' : `${facts.place} at a glance`}</h2>
      <p className="answer">
        {ranks.length > 0 ? (
          <>
            Of the {towns.length} towns shown, {facts.place} has {NAME_LIST_FORMAT.format(ranks)}.
          </>
        ) : (
          <>
            {facts.place} has <MetricValue id="population" /> residents on <MetricValue id="landArea" />.
          </>
        )}
      </p>

      {mapState.kind === 'ready' && <TownShapes map={mapState.map} focal={facts} compared={compared} />}
      {mapState.kind === 'loading' && <div className="town-shapes-loading" />}

      {/* The rows are grids, which removes a table's meaning in some browsers, so the roles state it. */}
      <table className="glance" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">
              <span className="visually-hidden">Town</span>
            </th>
            {CHARACTERISTICS.map(({ id, heading }) => (
              <th key={id} role="columnheader" scope="col">
                <MetricValue id={id}>{heading}</MetricValue>
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {towns.map((town) => (
            <tr key={town.key} role="row" className={town === facts ? 'is-focal' : undefined}>
              <th role="rowheader" scope="row">
                <TownLink town={town} />
              </th>
              {CHARACTERISTICS.map(({ id }) => {
                const reading = readMetric(id, town);
                const largest = Math.max(...towns.map((each) => readMetric(id, each)?.value ?? 0));

                return (
                  <td key={id} role="cell">
                    {reading ? textOf(id, reading) : 'Not available'}
                    <span className="glance-track" aria-hidden="true">
                      {reading && <span style={{ width: `${(reading.value / largest) * 100}%` }} />}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="note">
        The Census estimates residents and income from a survey, so both have a margin of error. Tap a heading for the
        details.
      </p>
      <SourceLine
        year={`Census ${facts.population.years}, land area ${facts.landArea.year}`}
        sources={readings.flatMap((reading) => reading.sources)}
      />
    </section>
  );
}
