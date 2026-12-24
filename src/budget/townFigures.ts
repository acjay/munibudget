/**
 * Figures worked out from a town's facts (see `src/data/townFacts.ts`) for the page: how property tax
 * on housing splits between homes and apartment buildings, next to where residents live; and which
 * sources a group of figures came from.
 *
 * Each function names the years it combines, because a town's facts can come from different years.
 */

import type { SourcedFigure, TownFacts } from '../data/townFacts.ts';

/** The fraction of taxable value that is housing: homes and apartment buildings. */
export function residentialShareOfTaxBase(facts: TownFacts): number {
  return facts.taxBaseShares.homes + facts.taxBaseShares.apartments;
}

/** How property tax on housing splits between homes and apartment buildings, and where residents live. */
export type ResidentialTaxFigures = {
  /** All property tax paid on housing, to every body: the town, the schools and the county. */
  residentialTax: number;

  /** The fractions of that tax paid on homes and on apartment buildings. */
  homesShareOfTax: number;
  apartmentsShareOfTax: number;

  /** The fractions of residents in homes or apartments who live in each. */
  homesShareOfResidents: number;
  apartmentsShareOfResidents: number;

  /** Property tax on homes per resident of a home, and on apartment buildings per resident of one. */
  homesTaxPerResident: number;
  apartmentsTaxPerResident: number;
};

/**
 * How property tax on housing splits between homes and apartment buildings, next to how residents
 * split between them. It combines the levy's year, the tax base shares' year and the Census years.
 * Throws if no residents live in either, as no share or figure per resident can be worked out.
 */
export function residentialTaxFigures(facts: TownFacts): ResidentialTaxFigures {
  const { homes, apartments } = facts.taxBaseShares;
  const inHomes = facts.residents.inHomes.estimate;
  const inApartments = facts.residents.inApartments.estimate;
  if (inHomes <= 0 || inApartments < 0) {
    throw new Error(`${facts.place} has no Census count of residents in homes to divide its tax by.`);
  }

  const homesTax = facts.levy.total * homes;
  const apartmentsTax = facts.levy.total * apartments;
  const residentialTax = homesTax + apartmentsTax;
  const residentsInHousing = inHomes + inApartments;

  return {
    residentialTax,
    homesShareOfTax: homesTax / residentialTax,
    apartmentsShareOfTax: apartmentsTax / residentialTax,
    homesShareOfResidents: inHomes / residentsInHousing,
    apartmentsShareOfResidents: inApartments / residentsInHousing,
    homesTaxPerResident: homesTax / inHomes,
    apartmentsTaxPerResident: inApartments > 0 ? apartmentsTax / inApartments : 0,
  };
}

/** A source written as a pointer to the one before it, such as "same Taxation file". */
const SAME_AS_ABOVE_SOURCE = /^same\b/i;

/**
 * The distinct sources of a group of figures, in order, without the ones that only point back to a
 * source before them.
 */
export function distinctSources(figures: SourcedFigure[]): string[] {
  const sources = figures.map((figure) => figure.source).filter((source) => !SAME_AS_ABOVE_SOURCE.test(source));

  return [...new Set(sources)];
}
