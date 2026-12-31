/**
 * Describes how the site's data differs from an earlier commit's, as Markdown tables for a pull request,
 * because the pull request itself changes only the pin (see `scripts/data-pin.ts`).
 *
 * - `describeChanges` takes the old and new contents of the data files, and gives the Markdown: a count of the
 *   towns affected, the names of the towns that are new, the figures that read differently on the page for the
 *   towns that were there before, and then every value that changed in the files.
 * - `hasChanges` says whether anything at all differs.
 *
 * Something new is named or counted, rather than listed value by value. A new town has hundreds of figures, and
 * none of them changes anything that a reader sees today, so listing them would hide the changes that do.
 *
 * `scripts/print-data-changes.ts` runs it, as `npm run data:changes`.
 */

import type { TownFacts } from '../src/data/townFacts.ts';
import { allMetricIds, formattedValue, metricFor } from '../src/metrics/metrics.ts';
import type { UnknownInTown } from '../src/data/snapshot.ts';
import type { SiteData, SiteDataBuild } from './pulled-data.ts';

/** One value that differs. `before` is null for a new value, and `after` for one that is gone. */
type Change = { where: string; what: string; before: string | null; after: string | null };

/**
 * The longest that each of the two tables, and each of the two lists of warnings, may be, in characters. GitHub
 * refuses a description of more than 65,536.
 */
const LONGEST_TABLE = 22_000;
const LONGEST_WARNING_LIST = 8_000;

/** The longest that the list of new towns, and the list of removed ones, may be, in characters. */
const LONGEST_TOWN_LIST = 2_500;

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

/** The changes to a list whose entries have IDs: how many entries are new or gone, and each value that differs in the rest. */
function changedEntries<Entry>(
  where: string,
  before: Entry[],
  after: Entry[],
  idOf: (entry: Entry) => string,
): Change[] {
  const old = new Map(before.map((entry) => [idOf(entry), entry]));
  const current = new Map(after.map((entry) => [idOf(entry), entry]));
  const added = [...current.keys()].filter((id) => !old.has(id));
  const removed = [...old.keys()].filter((id) => !current.has(id));

  return [
    ...(added.length > 0 ? [{ where, what: 'New entries', before: null, after: String(added.length) }] : []),
    ...(removed.length > 0 ? [{ where, what: 'Removed entries', before: String(removed.length), after: null }] : []),
    ...[...current].flatMap(([id, entry]) =>
      old.has(id)
        ? changedValues(where, old.get(id), entry).map((change) => ({ ...change, what: `${id} › ${change.what}` }))
        : [],
    ),
  ];
}

/** The towns of one version that the other does not have. */
function townsMissingFrom(other: TownFacts[], towns: TownFacts[]): TownFacts[] {
  const keys = new Set(other.map((town) => town.key));

  return towns.filter((town) => !keys.has(town.key));
}

/** A town's figure as the page shows it, with its year, or null if the town lacks it. */
function shownFigure(id: ReturnType<typeof allMetricIds>[number], town: TownFacts | undefined): string | null {
  const metric = metricFor(id);
  const value = town ? formattedValue(metric, town) : null;

  return town && value !== null ? `${value} (${metric.read(town)?.year})` : null;
}

/**
 * The metrics to compare. It leaves out those of the overview's bars, which are the other figures again in other
 * terms, such as per household, so that one change to a budget does not fill the table.
 */
const COMPARED_METRIC_IDS = allMetricIds().filter((id) => !id.startsWith('cost:'));

/** The figures that read differently on the page, for the towns in both versions. */
function changedFigures(before: TownFacts[], after: TownFacts[]): Change[] {
  const old = new Map(before.map((town) => [town.key, town]));

  return after
    .filter((town) => old.has(town.key))
    .toSorted((first, second) => first.place.localeCompare(second.place))
    .flatMap((town) =>
      COMPARED_METRIC_IDS.map((id) => ({
        where: town.place,
        what: metricFor(id).name,
        before: shownFigure(id, old.get(town.key)),
        after: shownFigure(id, town),
      })).filter((change) => change.before !== change.after),
    );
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

/** The towns in both versions whose budgets have a line that is new, gone, renamed, or of another amount. */
function townsWithChangedLines(before: SiteDataBuild, after: SiteDataBuild): TownFacts[] {
  return after.data.towns.filter(({ key }) => {
    const old = before.budgetLines[key];

    return old !== undefined && JSON.stringify(old) !== JSON.stringify(after.budgetLines[key]);
  });
}

/** Whether anything at all differs between two versions of the site's data. */
export function hasChanges(before: SiteDataBuild, after: SiteDataBuild): boolean {
  return (
    allChangedValues(before.data, after.data).length > 0 ||
    townsWithChangedLines(before, after).length > 0 ||
    changedValues('Left out', before.leftOut, after.leftOut).length > 0 ||
    changedValues('Unknown', before.unknown, after.unknown).length > 0
  );
}

/** The items of a list that fit in a number of characters, with a last one that says how many do not. */
function fittingItems(items: string[], what: string, longest = LONGEST_WARNING_LIST): string {
  const fitting: string[] = [];
  let length = 0;
  for (const item of items) {
    length += item.length + 1;
    if (length > longest) {
      fitting.push(`- …and ${items.length - fitting.length} more ${what}.`);
      break;
    }

    fitting.push(item);
  }

  return fitting.join('\n');
}

/**
 * A warning's Markdown: its heading, what it means, and an item for each new problem. The problems that the site's
 * data has already are only named, on one line, because this data does not introduce them. Empty if there are none.
 */
function warning<Problem extends { name: string }>(
  { heading, meaning, what }: { heading: string; meaning: string; what: string },
  { before, after }: { before: Problem[]; after: Problem[] },
  itemOf: (problem: Problem) => string,
): string[] {
  const known = new Set(before.map((problem) => JSON.stringify(problem)));
  const isKnown = (problem: Problem): boolean => known.has(JSON.stringify(problem));
  const introduced = after.filter((problem) => !isKnown(problem));
  const knownPlaces = [...new Set(after.filter(isKnown).map(({ name }) => cell(name)))];
  const unchanged = `Already so before this data: ${knownPlaces.join('; ')}.`;

  return [
    ...(introduced.length > 0
      ? [
          `### ⚠️ ${heading}`,
          meaning,
          fittingItems(
            introduced.map((problem) => itemOf(problem)),
            what,
          ),
        ]
      : []),
    ...(knownPlaces.length > 0
      ? [
          ...(introduced.length > 0 ? [] : [`### ${heading}: nothing new`]),
          unchanged.length > LONGEST_TOWN_LIST
            ? `Already so before this data: ${townCount(knownPlaces.length)}.`
            : unchanged,
        ]
      : []),
  ];
}

/** A warning that names each thing the site counts as "other" because its code does not know it. */
function unknownWarning(before: UnknownInTown[], after: UnknownInTown[]): string[] {
  return warning(
    {
      heading: 'Counted as “other”',
      meaning:
        'The site’s code does not know these yet. The towns are shown, and the amounts are in their totals, but the code should give each its own category:',
      what: 'of them',
    },
    { before, after },
    ({ name, item }) => `- **${cell(name)}:** the ${item.kind} ${code(item.name)}`,
  );
}

/** A warning that names each town left out, and why. */
function leftOutWarning(before: SiteDataBuild, after: SiteDataBuild): string[] {
  return warning(
    {
      heading: 'Towns left out',
      meaning:
        'Their files have errors, or something that the site’s code does not know yet, so the site cannot show them:',
      what: 'towns',
    },
    { before: before.leftOut, after: after.leftOut },
    ({ name, stateCode, reason }) => {
      const isShownNow = before.data.towns.some((town) => town.stateCode === stateCode);
      const consequence = isShownNow ? ' **It is on the site now, and merging this would remove it.**' : '';

      return `- **${cell(name)}:** ${code(reason.slice(0, LONGEST_REASON))}${consequence}`;
    },
  );
}

/** Every value that differs in the site's data files, with new and removed entries counted rather than listed. */
function allChangedValues(before: SiteData, after: SiteData): Change[] {
  return [
    ...changedEntries('Towns', before.towns, after.towns, (town) => town.key),
    ...changedEntries('Municipalities', before.municipalities, after.municipalities, ({ stateCode }) => stateCode),
    ...changedEntries('Sources', before.sources, after.sources, (source) => source.id),
  ];
}

/** A heading and the names of some towns, by county, or nothing if there are none. */
function townList(heading: string, towns: TownFacts[]): string[] {
  if (towns.length === 0) {
    return [];
  }

  const counties = [...new Set(towns.map((town) => town.county))].sort();
  const items = counties.map((county) => {
    const places = towns.filter((town) => town.county === county).map((town) => cell(town.place));

    return `- **${county}:** ${places.sort().join(', ')}`;
  });

  return [`### ${heading} (${towns.length})`, fittingItems(items, 'counties', LONGEST_TOWN_LIST)];
}

/** A count of towns in words, e.g. "1 town" or "30 towns". */
function townCount(count: number): string {
  return `${count} ${count === 1 ? 'town' : 'towns'}`;
}

/** The Markdown that describes the difference between two versions of the site's data. */
export function describeChanges(before: SiteDataBuild, after: SiteDataBuild): string {
  const values = allChangedValues(before.data, after.data);
  const figures = changedFigures(before.data.towns, after.data.towns);
  const added = townsMissingFrom(before.data.towns, after.data.towns);
  const removed = townsMissingFrom(after.data.towns, before.data.towns);
  const changedTownCount = new Set(figures.map((change) => change.where)).size;
  const keptTownCount = before.data.towns.length - removed.length;

  return [
    `**In short:** ${townCount(added.length)} added, ${townCount(removed.length)} removed, and figures that change for ${changedTownCount} of the ${townCount(keptTownCount)} already on the site.`,
    ...leftOutWarning(before, after),
    ...unknownWarning(before.unknown, after.unknown),
    ...townList('Towns removed', removed),
    ...townList('New towns', added),
    ...townList('Towns with changes to their budgets’ lines', townsWithChangedLines(before, after)),
    '### Figures that change for towns already on the site',
    table(figures),
    `<details><summary>Every value that changes in the site’s data (${values.length})</summary>`,
    table(values),
    '</details>',
  ].join('\n\n');
}
