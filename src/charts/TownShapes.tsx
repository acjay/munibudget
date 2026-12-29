/**
 * A row of towns' shapes, all drawn to one scale, so that their sizes can be compared. Dots fill each shape, each
 * standing for the same number of residents, so a town with more dots has more people, and one whose dots are closer
 * together is denser.
 *
 * The drawings are hidden from screen readers, because the table below them gives the same facts as numbers.
 */

import { useMemo, type ReactElement } from 'react';

import type { TownMap } from '../data/boundaries.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { TownLink } from '../metrics/TownLink.tsx';
import { NAME_LIST_FORMAT } from '../nameList.ts';
import { ringsOfPath } from '../sections/mapLabels.ts';
import { areaOfRings, placeDots, residentsPerDot } from './townDots.ts';

/** The longest side of the largest shape, in pixels. */
const LARGEST_SIDE = 132;

/** The room around each shape for its outline, in pixels. */
const OUTLINE_ROOM = 1.5;

/** The size of a dot, in pixels. */
const DOT_SIZE = 2;

/** How many times a town's land area its shape can be before a note says that the shape includes water. */
const WATER_RATIO = 1.15;

/** The lengths that the line showing the scale can have, in miles, and the longest that it can be, in pixels. */
const SCALE_MILES = [10, 5, 2, 1, 0.5, 0.25];
const LONGEST_SCALE = 80;

const COUNT_FORMAT = new Intl.NumberFormat('en-US');

/** A town's shape, ready to draw. */
type Drawing = {
  town: TownFacts;
  path: string;
  left: number;
  top: number;
  width: number;
  height: number;
  dots: string;
};

type Drawings = {
  /** Pixels in a map unit. */
  scale: number;
  dotValue: number;
  drawings: Drawing[];

  /** The towns whose shapes are partly water, such as a bay or a wide river. */
  withWater: TownFacts[];
};

/** Works out the scale, what a dot stands for, and each town's dots. */
function drawTowns(map: TownMap, towns: TownFacts[]): Drawings {
  const shapes = towns.flatMap((town) => {
    const shape = map.shapes.find(({ stateCode }) => stateCode === town.stateCode);

    return shape ? [{ town, shape, rings: ringsOfPath(shape.path) }] : [];
  });
  const longestSide = Math.max(
    ...shapes.map(({ shape: { bounds } }) => Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1])),
  );
  const scale = LARGEST_SIDE / longestSide;
  const dotValue = residentsPerDot(
    shapes.map(({ town, rings }) => ({ population: town.population.value, area: areaOfRings(rings) * scale ** 2 })),
  );

  const isPartlyWater = ({ town, rings }: (typeof shapes)[number]): boolean =>
    areaOfRings(rings) / map.unitsPerMile ** 2 > town.landArea.value * WATER_RATIO;

  return {
    scale,
    dotValue,
    withWater: shapes.filter(isPartlyWater).map(({ town }) => town),
    drawings: shapes.map(({ town, shape, rings }) => {
      const [left, top, right, bottom] = shape.bounds;
      const count = Math.max(1, Math.round(town.population.value / dotValue));

      return {
        town,
        path: shape.path,
        left,
        top,
        width: right - left,
        height: bottom - top,

        // Lines with no length and round ends, which draw as dots.
        dots: placeDots(rings, count)
          .map(([x, y]) => `M${x.toFixed(1)} ${y.toFixed(1)}h0`)
          .join(''),
      };
    }),
  };
}

type TownShapesProps = { map: TownMap; focal: TownFacts; compared: TownFacts[] };

export function TownShapes({ map, focal, compared }: TownShapesProps): ReactElement {
  const { scale, dotValue, drawings, withWater } = useMemo(
    () => drawTowns(map, [focal, ...compared]),
    [map, focal, compared],
  );
  const pixelsPerMile = map.unitsPerMile * scale;
  const scaleMiles =
    SCALE_MILES.find((miles) => miles * pixelsPerMile <= LONGEST_SCALE) ?? SCALE_MILES[SCALE_MILES.length - 1];
  const room = OUTLINE_ROOM / scale;

  return (
    <figure className="town-shapes">
      <ul>
        {drawings.map(({ town, path, left, top, width, height, dots }) => (
          <li key={town.key} className={town === focal ? 'is-focal' : undefined}>
            <svg
              aria-hidden="true"
              width={(width + 2 * room) * scale}
              height={(height + 2 * room) * scale}
              viewBox={`${left - room} ${top - room} ${width + 2 * room} ${height + 2 * room}`}
            >
              <path className="town-shape" d={path} />
              <path className="town-dots" d={dots} strokeWidth={DOT_SIZE / scale} />
            </svg>
            <span>
              <TownLink town={town} />
            </span>
          </li>
        ))}
      </ul>
      <figcaption>
        <span className="town-scale" style={{ width: scaleMiles * pixelsPerMile }} aria-hidden="true" />
        <span>
          {scaleMiles === 1 ? '1 mile' : `${scaleMiles} miles`}.{' '}
          {drawings.length > 1 && 'All towns are drawn to the same scale. '}
          Each dot stands for {COUNT_FORMAT.format(dotValue)} residents, spread evenly rather than where people live.
          {withWater.length > 0 &&
            ` The ${withWater.length === 1 ? 'shape' : 'shapes'} of ${NAME_LIST_FORMAT.format(withWater.map((town) => town.place))} ${withWater.length === 1 ? 'includes' : 'include'} water, so ${withWater.length === 1 ? 'it looks' : 'they look'} larger and less dense than the land is.`}
        </span>
      </figcaption>
    </figure>
  );
}
