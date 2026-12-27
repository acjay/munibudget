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
import type { TownLeftOut, UnknownInTown } from '../src/data/snapshot.ts';
import type { SiteData, SiteDataBuild } from './pulled-data.ts';

/** One value that differs. `before` is null for a new value, and `after` for one that is gone. */
type Change = { where: string; what: string; before: string | null; after: string | null };

/**
 * The longest that each of the two tables, and each of the two lists of warnings, may be, in characters. GitHub
 * refuses a description of more than 65,536.
 */
const LONGEST_TABLE = 22_000;
const LONGEST_WARNING_LIST = 8_000;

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

/** Text in code formatting, on one line, so that GitHub does not turn "#1" in a name into a link. */
function code(text: string): string {
  return `\`${text.replaceAll('`', "'").replaceAll(/\s+/g, ' ').trim()}\``;
}

/** Text that GitHub would turn into a link to an issue or a pull request, e.g. "FIRE DISTRICT #1". */
const ISSUE_LINK = /#\d/;

/** Text that is safe in a cell of a Markdown table. */
function cell(text: string | null): string {
  if (text !== null && ISSUE_LINK.test(text)) {
    return code(text).replaceAll('|', '\\|');
  }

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
    changedValues('Left out', before.leftOut, after.leftOut).length > 0 ||
    changedValues('Unknown', before.unknown, after.unknown).length > 0
  );
}

/** The items of a warning's list that fit, with a last one that says how many do not. */
function fittingItems(items: string[], what: string): string {
  const fitting: string[] = [];
  let length = 0;
  for (const item of items) {
    length += item.length + 1;
    if (length > LONGEST_WARNING_LIST) {
      fitting.push(`- …and ${items.length - fitting.length} more ${what}.`);
      break;
    }

    fitting.push(item);
  }

  return fitting.join('\n');
}

/** A warning that names each thing the site counts as "other" because its code does not know it; empty if there are none. */
function unknownWarning(unknown: UnknownInTown[]): string[] {
  if (unknown.length === 0) {
    return [];
  }

  return [
    '### ⚠️ Counted as “other”',
    'The site’s code does not know these yet. The towns are shown, and the amounts are in their totals, but the code should give each its own category:',
    fittingItems(
      unknown.map(({ name, item }) => `- **${cell(name)}:** the ${item.kind} ${code(item.name)}`),
      'of them',
    ),
  ];
}

/** A warning that names each town left out, and why; empty if there are none. */
function leftOutWarning(leftOut: TownLeftOut[], shownBefore: TownFacts[]): string[] {
  if (leftOut.length === 0) {
    return [];
  }

  const items = leftOut.map(({ name, stateCode, reason }) => {
    const isShownNow = shownBefore.some((town) => town.stateCode === stateCode);
    const consequence = isShownNow ? ' **It is on the site now, and merging this would remove it.**' : '';

    return `- **${cell(name)}:** ${code(reason.slice(0, LONGEST_REASON))}${consequence}`;
  });

  return [
    '### ⚠️ Towns left out',
    'Their files have errors, or something that the site’s code does not know yet, so the site cannot show them:',
    fittingItems(items, 'towns'),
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
    ...unknownWarning(after.unknown),
    '### Figures that change on the page',
    table(changedFigures(before.data.towns, after.data.towns)),
    `<details><summary>Every value that changes in the site’s data (${values.length})</summary>`,
    table(values),
    '</details>',
  ].join('\n\n');
}
