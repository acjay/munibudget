/**
 * Who lives in a town, from the Census Bureau's American Community Survey: the shares of residents by age,
 * and by race and ethnicity, the shares of households by kind, and the homes they live in. With them, the
 * town's population at each census.
 *
 * The survey asks a sample of residents, so every figure is an estimate with a margin of error, which is
 * wide in a small town. `readDemographics` works each share out from the survey's counts, and its margin of
 * error by the Census Bureau's own formulas for sums and for shares.
 */

import { z } from 'zod';

import { sourceIdsSchema, type SourceId } from './sources.ts';

/** A share of a town's residents or homes, from 0 to 1, with its margin of error at 90% confidence. */
export type ShareEstimate = {
  share: number;

  /** The two counts that the share is worked out from: of those it is about, and of all of them. */
  part: number;
  whole: number;
  marginOfError: number;
  sources: SourceId[];
};

/** A median or an average, with its margin of error, which is null if the Census does not publish one. */
export type MeasureEstimate = { value: number; marginOfError: number | null; sources: SourceId[] };

/** How a share is worked out from a table of the survey: the rows to add up, and the row they are a share of. */
type ShareRecipe = { table: string; rows: string[]; whole: string };

/** The rows of the table of ages for a span of ages, which counts men and women separately. */
function agesOf(ages: string[]): ShareRecipe {
  return { table: 'B01001', rows: ages.flatMap((age) => [`Male: ${age}`, `Female: ${age}`]), whole: 'Total' };
}

/** The rows of the table of race and ethnicity for people who are not Hispanic or Latino. */
function notHispanic(races: string[]): ShareRecipe {
  return { table: 'B03002', rows: races.map((race) => `Not Hispanic or Latino: ${race}`), whole: 'Total' };
}

/** Each share, and how it is worked out. See https://api.census.gov/data/2024/acs/acs5/groups.html for the tables. */
const SHARE_RECIPES = {
  under18: agesOf(['Under 5 years', '5 to 9 years', '10 to 14 years', '15 to 17 years']),
  from18To24: agesOf(['18 and 19 years', '20 years', '21 years', '22 to 24 years']),
  from25To44: agesOf(['25 to 29 years', '30 to 34 years', '35 to 39 years', '40 to 44 years']),
  from45To64: agesOf(['45 to 49 years', '50 to 54 years', '55 to 59 years', '60 and 61 years', '62 to 64 years']),
  over65: agesOf([
    '65 and 66 years',
    '67 to 69 years',
    '70 to 74 years',
    '75 to 79 years',
    '80 to 84 years',
    '85 years and over',
  ]),

  white: notHispanic(['White alone']),
  asian: notHispanic(['Asian alone']),
  black: notHispanic(['Black or African American alone']),
  hispanic: { table: 'B03002', rows: ['Hispanic or Latino'], whole: 'Total' },
  twoOrMoreRaces: notHispanic(['Two or more races']),
  otherRace: notHispanic([
    'American Indian and Alaska Native alone',
    'Native Hawaiian and Other Pacific Islander alone',
    'Some other race alone',
  ]),

  marriedCouples: { table: 'B11001', rows: ['Family households: Married-couple family'], whole: 'Total' },
  otherFamilies: { table: 'B11001', rows: ['Family households: Other family'], whole: 'Total' },
  livingAlone: { table: 'B11001', rows: ['Nonfamily households: Householder living alone'], whole: 'Total' },
  otherHouseholds: { table: 'B11001', rows: ['Nonfamily households: Householder not living alone'], whole: 'Total' },
  withChildren: { table: 'B11005', rows: ['Households with one or more people under 18 years'], whole: 'Total' },
  over65LivingAlone: {
    table: 'B11007',
    rows: ['Households with one or more people 65 years and over: 1-person household'],
    whole: 'Total',
  },

  ownerOccupied: { table: 'B25003', rows: ['Owner occupied'], whole: 'Total' },
  renterOccupied: { table: 'B25003', rows: ['Renter occupied'], whole: 'Total' },
  vacantHomes: { table: 'B25002', rows: ['Vacant'], whole: 'Total' },

  peopleInPoverty: { table: 'B17001', rows: ['Income in the past 12 months below poverty level'], whole: 'Total' },
  familiesInPoverty: { table: 'B17010', rows: ['Income in the past 12 months below poverty level'], whole: 'Total' },
} as const satisfies Record<string, ShareRecipe>;

/** The name of one of the shares. */
export type DemographicShare = keyof typeof SHARE_RECIPES;

export const DEMOGRAPHIC_SHARES = Object.keys(SHARE_RECIPES) as DemographicShare[];

/** The number of people a census counted, or the Census Bureau estimates, in a year. */
export type PopulationCount = {
  year: number;
  population: number;
  kind: 'census' | 'estimate';

  /** What makes the count hard to compare with the others, such as a change of the town's borders. */
  note: string | null;
  sources: SourceId[];
};

/** Who lives in a town. Each figure is null if the town's file does not have it. */
export type Demographics = {
  /** The survey's period, e.g. "2020-2024". */
  years: string;
  medianAge: MeasureEstimate | null;
  householdSize: MeasureEstimate | null;
  shares: Record<DemographicShare, ShareEstimate | null>;

  /** The town's population at each census, and the latest estimate, oldest first. */
  populationHistory: PopulationCount[];
};

/** A row of one of the survey's tables, as the town's file has it. */
type TableRow = { row: string; estimate: number | null; margin_of_error: number | null };

/** What `readDemographics` needs of a town's file: the survey's tables, and the source of each. */
type SurveyTables = {
  years: string;
  tables: Record<string, { rows: TableRow[] } | undefined>;
  sourceOf: (table: string) => SourceId;
};

/** The square root of the sum of some numbers' squares: the margin of error of a sum of estimates. */
function rootOfSquares(numbers: number[]): number {
  return Math.sqrt(numbers.reduce((sum, number) => sum + number ** 2, 0));
}

/**
 * A share of a table's whole, or null if the table is missing or has no figure for one of its rows. Throws
 * if the table does not have a row at all, because the tables are the same for every town.
 */
function shareFrom({ tables, sourceOf }: SurveyTables, { table, rows, whole }: ShareRecipe): ShareEstimate | null {
  const tableRows = tables[table]?.rows;
  if (!tableRows) {
    return null;
  }

  const [total, ...parts] = [whole, ...rows].map((label) => {
    const found = tableRows.find((candidate) => candidate.row === label);
    if (!found) {
      throw new Error(`Census table ${table} has no row "${label}".`);
    }

    return { estimate: found.estimate, marginOfError: found.margin_of_error };
  });
  if (!total.estimate || total.marginOfError === null) {
    return null;
  }

  let sum = 0;
  const margins: number[] = [];
  for (const { estimate, marginOfError } of parts) {
    if (estimate === null || marginOfError === null) {
      return null;
    }

    sum += estimate;
    margins.push(marginOfError);
  }

  // The Census Bureau's formula for a share takes off the whole's margin, or adds it if that leaves nothing.
  // See chapter 8 of https://www.census.gov/programs-surveys/acs/library/handbooks/general.html.
  const share = sum / total.estimate;
  const partsVariance = rootOfSquares(margins) ** 2;
  const wholeVariance = (share * total.marginOfError) ** 2;
  const variance = partsVariance >= wholeVariance ? partsVariance - wholeVariance : partsVariance + wholeVariance;

  return {
    share,
    part: sum,
    whole: total.estimate,
    marginOfError: Math.sqrt(variance) / total.estimate,
    sources: [sourceOf(table)],
  };
}

/** A median or an average from a table's row, or null if there is none. */
function measureFrom({ tables, sourceOf }: SurveyTables, table: string, label: string): MeasureEstimate | null {
  const found = tables[table]?.rows.find((candidate) => candidate.row === label);

  return found && found.estimate !== null
    ? { value: found.estimate, marginOfError: found.margin_of_error, sources: [sourceOf(table)] }
    : null;
}

/** Works out who lives in a town from the survey's tables in its file, and its population at each census. */
export function readDemographics(survey: SurveyTables, populationHistory: PopulationCount[]): Demographics {
  return {
    years: survey.years,
    medianAge: measureFrom(survey, 'B01002', 'Median age: Total'),
    householdSize: measureFrom(survey, 'B25010', 'Average household size: Total'),
    shares: Object.fromEntries(
      DEMOGRAPHIC_SHARES.map((share) => [share, shareFrom(survey, SHARE_RECIPES[share])]),
    ) as Demographics['shares'],
    populationHistory: [...populationHistory].sort((first, second) => first.year - second.year),
  };
}

const measureSchema = z.object({
  value: z.number(),
  marginOfError: z.number().nullable(),
  sources: sourceIdsSchema,
});

/** The schema for the demographics in the site's data file. */
export const demographicsSchema = z.object({
  years: z.string(),
  medianAge: measureSchema.nullable(),
  householdSize: measureSchema.nullable(),
  shares: z.record(
    z.enum(DEMOGRAPHIC_SHARES as [DemographicShare, ...DemographicShare[]]),
    z
      .object({
        share: z.number(),
        part: z.number(),
        whole: z.number(),
        marginOfError: z.number(),
        sources: sourceIdsSchema,
      })
      .nullable(),
  ),
  populationHistory: z.array(
    z.object({
      year: z.number().int(),
      population: z.number(),
      kind: z.enum(['census', 'estimate']),
      note: z.string().nullable(),
      sources: sourceIdsSchema,
    }),
  ),
}) satisfies z.ZodType<Demographics>;
