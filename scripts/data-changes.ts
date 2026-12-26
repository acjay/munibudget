/**
 * Describes how the site's data differs from an earlier commit's, as Markdown tables for a pull request,
 * because the data files themselves are too long to compare by eye.
 *
 * - `describeChanges` takes the old and new contents of the data files, and gives the Markdown: first the
 *   figures that read differently on the page, by town, then every value that changed in the files.
 *
 * `scripts/print-data-changes.ts` runs it, as `npm run data:changes`.
 */

import { z } from 'zod';

import { parseTowns, type TownFacts } from '../src/data/townFacts.ts';
import { allMetricIds, formattedValue, metricFor } from '../src/metrics/metrics.ts';

/** The parsed JSON of the site's three data files. */
export type DataFiles = { towns: unknown; municipalities: unknown; sources: unknown };

/** One value that differs. `before` is null for a new value, and `after` for one that is gone. */
type Change = { where: string; what: string; before: string | null; after: string | null };

/** The fields that name an entry of a list, in order of preference, so that a reordered list shows no change. */
const NAMING_FIELDS = ['key', 'stateCode', 'code', 'id', 'category', 'name', 'year'];

/** What to call an entry of a list: the value of its naming field, or its position if it has none. */
function entryName(entry: unknown, index: number): string {
  if (typeof entry !== 'object' || entry === null) {
    return String(index + 1);
  }

  const fields = new Map(Object.entries(entry));
  const field = NAMING_FIELDS.find((candidate) => fields.has(candidate));

  return field ? String(fields.get(field)) : String(index + 1);
}

/** Every number and text in some JSON, by its path, e.g. "budget › revenues › stateAid › amount". */
function valuesByPath(json: unknown, path: string[] = []): Map<string, string> {
  if (typeof json !== 'object' || json === null) {
    return new Map([[path.join(' › '), typeof json === 'number' ? json.toLocaleString('en-US') : String(json)]]);
  }

  const names = new Set<string>();
  const entries = Array.isArray(json)
    ? json.map((entry: unknown, index): [string, unknown] => {
        const name = entryName(entry, index);

        // Two entries can share a name, such as two budget lines, so the later one also gets its position.
        const uniqueName = names.has(name) ? `${name} (${index + 1})` : name;
        names.add(uniqueName);

        return [uniqueName, entry];
      })
    : Object.entries(json);

  return new Map(entries.flatMap(([name, value]) => [...valuesByPath(value, [...path, name])]));
}

/** The values that differ between two versions of some JSON. */
function changedValues(where: string, before: unknown, after: unknown): Change[] {
  const [old, current] = [valuesByPath(before), valuesByPath(after)];

  return [...new Set([...old.keys(), ...current.keys()])]
    .filter((path) => old.get(path) !== current.get(path))
    .map((path) => ({ where, what: path, before: old.get(path) ?? null, after: current.get(path) ?? null }));
}

/** A town's figure as the page shows it, with its year, or null if the town lacks it. */
function shownFigure(id: ReturnType<typeof allMetricIds>[number], town: TownFacts | undefined): string | null {
  const metric = metricFor(id);
  const value = town ? formattedValue(metric, town) : null;

  return town && value !== null ? `${value} (${metric.read(town)?.year})` : null;
}

/** The figures that read differently on the page, for every town in either version. */
function changedFigures(before: TownFacts[], after: TownFacts[]): Change[] {
  const places = [...new Set([...before, ...after].map((town) => town.place))].sort();

  return places.flatMap((place) => {
    const [old, current] = [before, after].map((towns) => towns.find((town) => town.place === place));

    return allMetricIds()
      .map((id) => ({
        where: place,
        what: metricFor(id).name,
        before: shownFigure(id, old),
        after: shownFigure(id, current),
      }))
      .filter((change) => change.before !== change.after);
  });
}

/** Text that is safe in a cell of a Markdown table. */
function cell(text: string | null): string {
  return text === null ? '*none*' : text.replaceAll('|', '\\|').replaceAll('<', '&lt;').replaceAll('\n', ' ');
}

/** A Markdown table of changes, or a line saying that there are none. */
function table(changes: Change[]): string {
  if (changes.length === 0) {
    return 'No changes.';
  }

  const rows = changes.map(
    ({ where, what, before, after }) => `| ${[where, what, before, after].map(cell).join(' | ')} |`,
  );

  return ['| Where | What | Before | After |', '| --- | --- | --- | --- |', ...rows].join('\n');
}

/**
 * The Markdown that describes the difference between two versions of the data. If the old version was made
 * for an older form of the site's data, it says that the page's figures cannot be compared, and still lists
 * the values. Throws a Zod error if the new version is not what the site expects.
 */
export function describeChanges(before: DataFiles, after: DataFiles): string {
  const current = parseTowns(after.towns);
  let figures: string;
  try {
    figures = table(changedFigures(parseTowns(before.towns), current));
  } catch (error) {
    if (!(error instanceof z.ZodError)) {
      throw error;
    }

    figures = 'Cannot be compared, because the form of the data changed. See the values below.';
  }

  const values = [
    ...changedValues('Towns', before.towns, after.towns),
    ...changedValues('Municipalities', before.municipalities, after.municipalities),
    ...changedValues('Sources', before.sources, after.sources),
  ];

  return [
    '### Figures that change on the page',
    figures,
    `<details><summary>Every value that changes in the data files (${values.length})</summary>`,
    table(values),
    '</details>',
  ].join('\n\n');
}
