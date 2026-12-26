/**
 * Finding the towns nearest to a town, which the page compares it with until the reader chooses others.
 *
 * Neighbors make a useful first comparison, because residents know them, and they often share a county,
 * and pay similar prices for the same services.
 */

import type { Location, TownFacts } from './townFacts.ts';

/** The number of degrees in half a turn, to turn degrees into radians. */
const HALF_TURN_DEGREES = 180;

/**
 * How far apart two points are, in radians of the Earth's surface, by the haversine formula. It only ranks
 * distances, so there is no need to turn it into miles.
 */
function angularDistance(from: Location, to: Location): number {
  const [fromLatitude, fromLongitude, toLatitude, toLongitude] = [
    from.latitude,
    from.longitude,
    to.latitude,
    to.longitude,
  ].map((degrees) => (degrees * Math.PI) / HALF_TURN_DEGREES);
  const haversine =
    Math.sin((toLatitude - fromLatitude) / 2) ** 2 +
    Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin((toLongitude - fromLongitude) / 2) ** 2;

  return 2 * Math.asin(Math.sqrt(haversine));
}

/**
 * The towns nearest to the focal town, nearest first, without the focal town, at most `count` of them.
 * Towns whose location is not known come last, in the order given, as they all do if the focal town's is
 * not known.
 */
export function nearestTowns(focal: TownFacts, towns: TownFacts[], count: number): TownFacts[] {
  return towns
    .filter((town) => town.key !== focal.key)
    .map((town) => ({
      town,
      distance: focal.location && town.location ? angularDistance(focal.location, town.location) : Math.PI,
    }))
    .sort((first, second) => first.distance - second.distance)
    .slice(0, count)
    .map(({ town }) => town);
}
