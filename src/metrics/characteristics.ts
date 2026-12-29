/** The basic characteristics that the overview compares the towns by, and the words for where a town ranks in each. */

import type { TownFacts } from '../data/townFacts.ts';
import { ordinal } from '../ordinal.ts';
import { readMetric, type NumberMetricId } from './metrics.ts';

/** A characteristic that the table compares. */
export type Characteristic = {
  id: Extract<NumberMetricId, 'population' | 'landArea' | 'populationDensity' | 'medianHouseholdIncome'>;

  /** The heading of its column. */
  heading: string;

  /** The words for having the most of it and the least, and what follows them, e.g. "the most residents". */
  most: string;
  least: string;
  noun: string;
};

export const CHARACTERISTICS: Characteristic[] = [
  { id: 'population', heading: 'Residents', most: 'most', least: 'fewest', noun: 'residents' },
  { id: 'landArea', heading: 'Square miles of land', most: 'most', least: 'least', noun: 'land' },
  { id: 'populationDensity', heading: 'Residents per square mile', most: 'highest', least: 'lowest', noun: 'density' },
  {
    id: 'medianHouseholdIncome',
    heading: 'Median household income',
    most: 'highest',
    least: 'lowest',
    noun: 'median household income',
  },
];

/**
 * Where a town ranks for a characteristic, counted from the nearer end, e.g. "the 2nd fewest residents". Null if the
 * town has no value or shares it with another town, or if no other town has one.
 */
export function rankPhrase(characteristic: Characteristic, focal: TownFacts, compared: TownFacts[]): string | null {
  const focalValue = readMetric(characteristic.id, focal)?.value;
  const others = compared.flatMap((town) => readMetric(characteristic.id, town)?.value ?? []);
  if (focalValue === undefined || others.length === 0 || others.includes(focalValue)) {
    return null;
  }

  const fromTop = others.filter((value) => value > focalValue).length + 1;
  const fromBottom = others.length + 2 - fromTop;
  const isNearerTop = fromTop <= fromBottom;
  const rank = Math.min(fromTop, fromBottom);

  return `the ${rank > 1 ? `${ordinal(rank)} ` : ''}${isNearerTop ? characteristic.most : characteristic.least} ${characteristic.noun}`;
}
