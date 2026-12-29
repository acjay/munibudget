/**
 * The names on the town chooser's map: every county's on the state's map, or the towns' on a county's. A name
 * is inside its shape, or beside the map with a line to it. `mapNameItems.ts` lists
 * the names, and `mapLabels.ts` decides where each goes.
 *
 * Placing the names takes some work, so they are a component of their own, which React draws again only when
 * its props change, and not each time the mouse moves over the map.
 */

import { memo, type ReactElement } from 'react';

import { LINE_HEIGHT, placeLabels, type Box } from './mapLabels.ts';
import { itemsToName, type NamedPlaces, type Placing } from './mapNameItems.ts';

/** The corner of a county's map that the button to the whole state covers, in pixels. */
const BACK_BUTTON_BOX: Box = { left: 0, top: 0, right: 118, bottom: 46 };

/** The canvas that measures names, made when the first one is measured. */
let measuringContext: CanvasRenderingContext2D | null = null;

/** The width of a name in the page's font, in pixels. */
function measureName(text: string, fontSize: number, isBold: boolean): number {
  measuringContext ??= document.createElement('canvas').getContext('2d');
  if (!measuringContext) {
    throw new Error('This browser cannot measure text on a canvas.');
  }

  measuringContext.font = `${isBold ? 700 : 400} ${fontSize}px ${getComputedStyle(document.body).fontFamily}`;

  return measuringContext.measureText(text).width;
}

type MapNamesProps = NamedPlaces &
  Placing & {
    /** The size of the space that the map is in, in pixels. */
    width: number;
    height: number;
  };

export const MapNames = memo(function MapNames({
  width,
  height,
  scale,
  offsetX,
  offsetY,
  ...places
}: MapNamesProps): ReactElement {
  const labels = placeLabels({
    items: itemsToName(places, { scale, offsetX, offsetY }),
    width,
    height,
    keepClear: places.county === null ? [] : [BACK_BUTTON_BOX],
    measure: measureName,
  });

  return (
    <g className="map-names">
      {labels.map(({ leader, key }) => {
        if (!leader) {
          return null;
        }

        const [[x1, y1], [x2, y2]] = [leader.from, leader.to];

        return (
          <g key={key} className="map-leader">
            <line className="map-leader-halo" x1={x1} y1={y1} x2={x2} y2={y2} />
            <line x1={x1} y1={y1} x2={x2} y2={y2} />
            <circle cx={x2} cy={y2} r={2.5} />
          </g>
        );
      })}
      {labels.map(({ key, lines, fontSize, x, y, leader }) => (
        <text
          key={key}
          data-code={leader ? key : undefined}
          className={key === places.focal?.stateCode && places.county !== null ? 'is-viewing' : undefined}
          fontSize={fontSize}
        >
          {lines.map((line, index) => (
            <tspan key={line} x={x} y={y + (index - (lines.length - 1) / 2) * fontSize * LINE_HEIGHT}>
              {line}
            </tspan>
          ))}
        </text>
      ))}
    </g>
  );
});
