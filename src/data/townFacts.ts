/**
 * A town's facts: the real figures collected for one town, each with the year it describes and the
 * source it came from. They come from a summary file the data-collection work produces (see
 * `docs/data-collection.md`), such as `towns/metuchen.json`.
 *
 * Unlike `TownYear`, which holds one year's complete budget for the charts, a town's facts can mix
 * years, and can leave out what has not been collected yet. Each figure carries its own year, and
 * the page shows it next to the figure.
 *
 * `parseTownFacts` checks a summary file against the schema below and turns it into the `TownFacts`
 * type. It throws a Zod error naming the field when the file does not match.
 */

import { z } from 'zod';

/** A figure from a source: its value, the year it describes, and where it came from. */
export type SourcedFigure = {
  value: number;
  year: number;
  source: string;
};

/** A figure that the summary file gives for several years, oldest first. */
export type FigureByYear = {
  year: number;
  value: number;
}[];

/** The shares of a town's taxable value held by each class of property, as fractions of 1. */
export type TaxBaseShares = {
  year: number;
  source: string;

  /** Houses with one to four families (class 2). */
  homes: number;

  /** Buildings with five or more apartments (class 4C). */
  apartments: number;

  /** Commercial and industrial property together (classes 4A and 4B). */
  businesses: number;

  /** Vacant land (class 1). */
  vacantLand: number;

  /** Farms (classes 3A and 3B). */
  farms: number;
};

/** Everything collected so far about one town. */
export type TownFacts = {
  townName: string;
  county: string;

  /** The date the summary file was prepared, as written in it (YYYY-MM-DD). */
  prepared: string;

  /** The number of residents, with the survey years it describes, e.g. "ACS 5-year 2020-2024". */
  population: { value: number; years: string; source: string };

  /** The market value of all taxable property, as the state estimates it (equalized value). */
  equalizedValue: SourcedFigure;

  /** The equalized value divided by the population: the town's tax base per resident. */
  equalizedValuePerResident: FigureByYear;

  /** The assessed value of all taxable property, on which tax rates are set. */
  netTaxableValue: SourcedFigure;

  /** Assessed value as a fraction of market value, by year (0.33 for a third). */
  equalizationRatio: FigureByYear;

  taxBaseShares: TaxBaseShares;

  /** The average tax bill, assessment and sale price of a home (class 2), and its tax rates. */
  typicalHome: {
    year: number;
    averageBill: SourcedFigure;
    averageAssessment: SourcedFigure;
    averageSalePrice: SourcedFigure;

    /** The tax rate on assessed value, in dollars per $100. */
    taxRatePer100: SourcedFigure;

    /** The tax rate on market value, as a fraction (0.0246 for 2.46%). */
    effectiveRate: SourcedFigure;
  };

  /** The town's own adopted budget: its total, and the part raised by property tax. */
  municipalBudget: {
    year: number;
    source: string;
    total: number;

    /** The town's property tax levy, which includes the library's. */
    raisedByTaxes: number;
  };

  /** The town's net debt, and that debt as a fraction of its equalized value. */
  debt: {
    year: number;
    source: string;
    netDebt: number;

    /** Net debt over the average equalized value of the last three years, as a fraction. */
    shareOfEqualizedValue: number;
  };

  /** What the summary file says it does not contain yet, in its own words. */
  notCollected: string[];
};

/** The number of percentage points in a whole, to turn percentages into fractions. */
const PERCENT = 100;

/** A dollar figure with its year and source, as the summary file writes it. */
const sourcedFigureSchema = z.object({
  value: z.number(),
  year: z.number().int(),
  source: z.string(),
});

/** A dollar figure whose year is given by the object it is in, as the summary file writes it. */
const figureWithSourceSchema = z.object({ value: z.number(), source: z.string() });

const figureByYearSchema = z.array(z.object({ year: z.number().int(), value: z.number() })).min(1);

/** The summary file's shape, in its own field names. Fields the site does not use are left out. */
const summaryFileSchema = z.object({
  prepared: z.string(),
  town: z.object({
    name: z.string(),
    county: z.string(),
    population: z.object({ value: z.number().positive(), year: z.string(), source: z.string() }),
  }),
  property_base: z.object({
    equalized_value: sourcedFigureSchema,
    equalized_value_per_resident: figureByYearSchema,
    net_taxable_value: sourcedFigureSchema,
    equalization_ratio_pct: figureByYearSchema,
    share_of_taxable_value_pct: z.object({
      year: z.number().int(),
      source: z.string(),
      residential_class_2: z.number(),
      commercial_industrial_4A_4B: z.number(),
      apartments_4C: z.number(),
      vacant_class_1: z.number(),
      farm_3A_3B: z.number(),
    }),
  }),
  taxes_for_a_typical_home: z.object({
    year: z.number().int(),
    average_residential_tax_bill: figureWithSourceSchema,
    average_assessment: figureWithSourceSchema,
    average_sales_price: figureWithSourceSchema,
    general_tax_rate_nominal_per_100: figureWithSourceSchema,
    effective_rate_pct_of_true_value: figureWithSourceSchema,
  }),
  municipal_budget_2026_adopted: z.object({
    year: z.number().int(),
    source: z.string(),
    total_revenues: z.object({ value: z.number().positive() }),
    amount_to_be_raised_by_taxes: z.object({ value: z.number().nonnegative() }),
  }),
  debt: z.object({
    year: z.number().int(),
    source: z.string(),
    net_debt: z.object({ value: z.number() }),
    net_debt_pct_of_basis: z.object({ value: z.number() }),
  }),
  missing_from_this_draft: z.array(z.string()),
});

type SummaryFile = z.infer<typeof summaryFileSchema>;

/** Sorts figures by year, oldest first, and turns percentages into fractions where asked. */
function byYear(figures: FigureByYear, divisor = 1): FigureByYear {
  return [...figures]
    .sort((first, second) => first.year - second.year)
    .map((figure) => ({ year: figure.year, value: figure.value / divisor }));
}

/** The summary file's figures, in the site's own names and units. */
function toTownFacts(file: SummaryFile): TownFacts {
  const shares = file.property_base.share_of_taxable_value_pct;
  const home = file.taxes_for_a_typical_home;
  const budget = file.municipal_budget_2026_adopted;

  /** A figure whose year is the typical-home section's. */
  function ofHomeYear(figure: { value: number; source: string }, divisor = 1): SourcedFigure {
    return { value: figure.value / divisor, year: home.year, source: figure.source };
  }

  return {
    townName: file.town.name,
    county: file.town.county,
    prepared: file.prepared,
    population: {
      value: file.town.population.value,
      years: file.town.population.year,
      source: file.town.population.source,
    },
    equalizedValue: file.property_base.equalized_value,
    equalizedValuePerResident: byYear(file.property_base.equalized_value_per_resident),
    netTaxableValue: file.property_base.net_taxable_value,
    equalizationRatio: byYear(file.property_base.equalization_ratio_pct, PERCENT),
    taxBaseShares: {
      year: shares.year,
      source: shares.source,
      homes: shares.residential_class_2 / PERCENT,
      apartments: shares.apartments_4C / PERCENT,
      businesses: shares.commercial_industrial_4A_4B / PERCENT,
      vacantLand: shares.vacant_class_1 / PERCENT,
      farms: shares.farm_3A_3B / PERCENT,
    },
    typicalHome: {
      year: home.year,
      averageBill: ofHomeYear(home.average_residential_tax_bill),
      averageAssessment: ofHomeYear(home.average_assessment),
      averageSalePrice: ofHomeYear(home.average_sales_price),
      taxRatePer100: ofHomeYear(home.general_tax_rate_nominal_per_100),
      effectiveRate: ofHomeYear(home.effective_rate_pct_of_true_value, PERCENT),
    },
    municipalBudget: {
      year: budget.year,
      source: budget.source,
      total: budget.total_revenues.value,
      raisedByTaxes: budget.amount_to_be_raised_by_taxes.value,
    },
    debt: {
      year: file.debt.year,
      source: file.debt.source,
      netDebt: file.debt.net_debt.value,
      shareOfEqualizedValue: file.debt.net_debt_pct_of_basis.value / PERCENT,
    },
    notCollected: file.missing_from_this_draft,
  };
}

/**
 * Checks a town's summary file and returns its facts. Takes the file's parsed JSON. Throws a Zod
 * error that names each field that is missing or of the wrong type.
 */
export function parseTownFacts(json: unknown): TownFacts {
  return toTownFacts(summaryFileSchema.parse(json));
}
