/**
 * Describes how the site's data differs from an earlier commit's, as Markdown tables for a pull request,
 * because the pull request itself changes only the pin (see `scripts/data-pin.ts`).
 *
 * - `describeChanges` takes the old and new contents of the data files, and gives the Markdown: first the
 *   figures that read differently on the page, by town, then every value that changed in the files.
 *
 * `scripts/print-data-changes.ts` runs it, as `npm run data:changes`.
 */

import type { TownFacts } from '../src/data/townFacts.ts';
import { allMetricIds, formattedValue, metricFor } from '../src/metrics/metrics.ts';
import type { TownLeftOut } from '../src/data/snapshot.ts';
import type { SiteData, SiteDataBuild } from './pulled-data.ts';

/** One value that differs. `before` is null for a new value, and `after` for one that is gone. */
type Change = { where: string; what: string; before: string | null; after: string | null };

/**
 * The longest that each of the two tables, and the list of the towns left out, may be, in characters. GitHub
 * refuses a description of more than 65,536.
 */
const LONGEST_TABLE = 24_000;
const LONGEST_LEFT_OUT_LIST = 12_000;

/** The most of the reason that a town is left out to show, in characters. */
const LONGEST_REASON = 600;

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

/** A Markdown table of changes, or a line saying that there are none. It leaves out the rows that do not fit. */
function table(changes: Change[]): string {
  if (changes.length === 0) {
    return 'No changes.';
  }

  const rows: string[] = [];
  let length = 0;
  for (const { where, what, before, after } of changes) {
    const row = `| ${[where, what, before, after].map(cell).join(' | ')} |`;
    length += row.length + 1;
    if (length > LONGEST_TABLE) {
      break;
    }

    rows.push(row);
  }

  const lines = ['| Where | What | Before | After |', '| --- | --- | --- | --- |', ...rows].join('\n');
  const left = changes.length - rows.length;

  return left === 0 ? lines : `${lines}\n\n…and ${left} more, which do not fit here.`;
}

/** Whether anything at all differs between two versions of the site's data. */
export function hasChanges(before: SiteDataBuild, after: SiteDataBuild): boolean {
  return (
    allChangedValues(before.data, after.data).length > 0 ||
    changedValues('Left out', before.leftOut, after.leftOut).length > 0
  );
}

/** A warning that names each town left out, and why; empty if there are none. */
function leftOutWarning(leftOut: TownLeftOut[], shownBefore: TownFacts[]): string[] {
  if (leftOut.length === 0) {
    return [];
  }

  const items: string[] = [];
  let length = 0;
  for (const { name, reason } of leftOut) {
    const isShownNow = shownBefore.some((town) => name.toLowerCase() === `${town.place} ${town.kind}`.toLowerCase());
    const consequence = isShownNow ? ' **It is on the site now, and merging this would remove it.**' : '';
    const item = `- **${cell(name)}:** ${cell(reason.slice(0, LONGEST_REASON))}${consequence}`;
    length += item.length + 1;
    if (length > LONGEST_LEFT_OUT_LIST) {
      items.push(`- …and ${leftOut.length - items.length} more towns.`);
      break;
    }

    items.push(item);
  }

  return [
    '### ⚠️ Towns left out',
    'Their files have errors, or something that the site’s code does not know yet, so the site cannot show them:',
    items.join('\n'),
  ];
}

function allChangedValues(before: SiteData, after: SiteData): Change[] {
  return [
    ...changedValues('Towns', before.towns, after.towns),
    ...changedValues('Municipalities', before.municipalities, after.municipalities),
    ...changedValues('Sources', before.sources, after.sources),
  ];
}

/** The Markdown that describes the difference between two versions of the site's data. */
export function describeChanges(before: SiteDataBuild, after: SiteDataBuild): string {
  const values = allChangedValues(before.data, after.data);

  return [
    ...leftOutWarning(after.leftOut, before.data.towns),
    '### Figures that change on the page',
    table(changedFigures(before.data.towns, after.data.towns)),
    `<details><summary>Every value that changes in the site’s data (${values.length})</summary>`,
    table(values),
    '</details>',
  ].join('\n\n');
}
