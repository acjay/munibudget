/**
 * The town chooser's map: every New Jersey municipality in its own shape, shaded by whether the reader is
 * viewing it, comparing it, or could. Its main pieces:
 *
 * - **The shapes,** with the borders between counties drawn over them.
 * - **The names,** of counties on the state's map and of towns on a county's, where they fit.
 * - **The bar** under the map: what the shades mean and, once the reader taps a town, its name, with a button
 *   to view it.
 *
 * ## Interaction design
 *
 * The map shows the whole state, where towns are too small to tap, so tapping anywhere chooses a county.
 * The map then zooms to the county. There, tapping a town that the site has data for adds it to the
 * comparison or removes it, as in the listing. The counties around it are fainter, and tapping anywhere in one
 * zooms to it. A mouse shows the name of what a tap would choose: a town in the county, or another county,
 * whose towns all stand out together.
 *
 * The map is hidden from screen readers and the keyboard, because the listing beside it does the same.
 */

import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactElement } from 'react';

import { boundsOfTowns, type TownMap as TownMapData, type TownShape } from '../data/boundaries.ts';
import { shortName, type Municipality } from '../data/municipalityDirectory.ts';
import type { TownFacts } from '../data/townFacts.ts';

/** What a town is to the reader, which its shade shows. */
type TownStatus = 'viewing' | 'compared' | 'available' | 'unavailable';

/** The shades' meanings, in the order the bar lists them. */
const STATUS_LABELS: Record<TownStatus, string> = {
  viewing: 'Viewing',
  compared: 'Compared',
  available: 'Available',
  unavailable: 'Not yet available',
};

/** The room, in pixels, between the shapes that the map zooms to and its edges. */
const MARGIN = 14;

/** About how wide a letter of a name is, in pixels, to tell whether a name fits. */
const LETTER_WIDTH = 6;

/** How much wider than the largest circle inside a town its name can be, as most towns are longer than that circle. */
const NAME_OVERHANG = 1.5;

/** The height of a line of names, in pixels. */
const NAME_HEIGHT = 13;

type TownMapProps = {
  map: TownMapData;
  directory: Municipality[];

  /** The towns the site has data for. */
  towns: TownFacts[];
  focal: TownFacts;
  compared: TownFacts[];

  /** The county to zoom to, or null for the whole state. */
  county: string | null;

  /** The state codes of the towns that match a search, or null if there is no search. */
  matchingCodes: Set<string> | null;

  /** Why a town cannot be added to the comparison, in words, or null if it can be. */
  unavailableReason: (town: TownFacts | undefined) => string | null;
  onChooseCounty: (county: string) => void;

  /** Called when the reader goes back from a county to the whole state. */
  onShowState: () => void;
  onView: (key: string) => void;
  onToggleCompared: (key: string) => void;
};

/** A name on the map, centered on a point in pixels. */
type MapName = { key: string; text: string; x: number; y: number; isViewing: boolean };

/** Leaves out each name that would overlap one before it, so the names that matter most come first. */
function withoutOverlaps(names: MapName[]): MapName[] {
  return names.reduce<MapName[]>((placed, name) => {
    const isOverlapping = placed.some(
      (other) =>
        Math.abs(other.y - name.y) < NAME_HEIGHT &&
        Math.abs(other.x - name.x) < ((other.text.length + name.text.length) * LETTER_WIDTH) / 2,
    );

    return isOverlapping ? placed : [...placed, name];
  }, []);
}

export function TownMap({
  map,
  directory,
  towns,
  focal,
  compared,
  county,
  matchingCodes,
  unavailableReason,
  onChooseCounty,
  onShowState,
  onView,
  onToggleCompared,
}: TownMapProps): ReactElement {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  // The municipality under the mouse, at a point in pixels, and the state code of the town that was last tapped.
  const [hovered, setHovered] = useState<{ municipality: Municipality; x: number; y: number } | null>(null);
  const [tappedCode, setTappedCode] = useState<string | null>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(canvas);

    return () => observer.disconnect();
  }, []);

  const municipalityByCode = useMemo(
    () => new Map(directory.map((municipality) => [municipality.stateCode, municipality])),
    [directory],
  );
  const townByCode = useMemo(() => new Map(towns.map((town) => [town.stateCode, town])), [towns]);

  function statusOf(code: string): TownStatus {
    if (code === focal.stateCode) {
      return 'viewing';
    }

    if (compared.some((town) => town.stateCode === code)) {
      return 'compared';
    }

    return townByCode.has(code) ? 'available' : 'unavailable';
  }

  // The county that a tap would zoom to, if the mouse is over one.
  const hoveredCounty = hovered && hovered.municipality.county !== county ? hovered.municipality.county : null;

  /** The class names that shade a shape. */
  function shapeClass(shape: TownShape): string {
    const countyOfShape = municipalityByCode.get(shape.stateCode)?.county;
    const isOutside = county !== null && countyOfShape !== county;
    const isUnmatched = matchingCodes !== null && !matchingCodes.has(shape.stateCode);

    // The viewed town always stands out, as the place to look from.
    const isFaded = (isOutside || isUnmatched) && shape.stateCode !== focal.stateCode;

    return [
      'map-town',
      `is-${statusOf(shape.stateCode)}`,
      isFaded ? 'is-faded' : '',
      isOutside ? 'is-outside' : '',
      countyOfShape === hoveredCounty ? 'is-in-hovered-county' : '',
    ].join(' ');
  }

  // Fit the state, or the county, in the middle of the space there is.
  const shapesOfCounty = (name: string): TownShape[] =>
    map.shapes.filter((shape) => municipalityByCode.get(shape.stateCode)?.county === name);
  const [left, top, right, bottom] = boundsOfTowns(map, county === null ? [] : shapesOfCounty(county));
  const scale = Math.max(
    0,
    Math.min((size.width - 2 * MARGIN) / (right - left), (size.height - 2 * MARGIN) / (bottom - top)),
  );
  const offsetX = size.width / 2 - ((left + right) / 2) * scale;
  const offsetY = size.height / 2 - ((top + bottom) / 2) * scale;

  /** The names that fit: the counties', or those of the towns in the county, with the viewed town's always. */
  function namesToShow(): MapName[] {
    if (county === null) {
      return [...new Set(directory.map((municipality) => municipality.county))].flatMap((name) => {
        const [countyLeft, countyTop, countyRight, countyBottom] = boundsOfTowns(map, shapesOfCounty(name));
        if ((countyRight - countyLeft) * scale < name.length * LETTER_WIDTH) {
          return [];
        }

        const x = ((countyLeft + countyRight) / 2) * scale + offsetX;
        const y = ((countyTop + countyBottom) / 2) * scale + offsetY;

        return [{ key: name, text: name, x, y, isViewing: false }];
      });
    }

    return shapesOfCounty(county).flatMap((shape) => {
      const municipality = municipalityByCode.get(shape.stateCode);
      const isViewing = shape.stateCode === focal.stateCode;
      const text = municipality ? shortName(municipality) : '';
      const roomForName = shape.middle.room * 2 * scale * NAME_OVERHANG;
      if (!isViewing && text.length * LETTER_WIDTH > roomForName) {
        return [];
      }

      return [
        {
          key: shape.stateCode,
          text,
          x: shape.middle.x * scale + offsetX,
          y: shape.middle.y * scale + offsetY,
          isViewing,
        },
      ];
    });
  }

  /** The municipality whose shape an event happened on, if it was on one. */
  function municipalityAt(event: { target: EventTarget }): Municipality | undefined {
    const code = event.target instanceof SVGElement ? event.target.dataset.code : undefined;

    return code === undefined ? undefined : municipalityByCode.get(code);
  }

  /** Shows the name under a mouse. A finger has no use for it, as tapping a town names it in the bar. */
  function handlePointerMove(event: PointerEvent<SVGSVGElement>): void {
    const municipality = municipalityAt(event);
    if (event.pointerType !== 'mouse' || !municipality) {
      setHovered(null);

      return;
    }

    const box = event.currentTarget.getBoundingClientRect();
    setHovered({
      municipality,
      x: event.clientX - box.left,
      y: event.clientY - box.top,
    });
  }

  function handleTap(event: { target: EventTarget }): void {
    const municipality = municipalityAt(event);
    if (!municipality) {
      return;
    }

    if (municipality.county !== county) {
      setHovered(null);
      setTappedCode(null);
      onChooseCounty(municipality.county);

      return;
    }

    const town = townByCode.get(municipality.stateCode);
    setTappedCode(municipality.stateCode);
    if (town && unavailableReason(town) === null) {
      onToggleCompared(town.key);
    }
  }

  // The listing can move to another county, which leaves the town that was tapped behind.
  const lastTapped = tappedCode === null ? undefined : municipalityByCode.get(tappedCode);
  const tapped = lastTapped?.county === county ? lastTapped : undefined;
  const tappedTown = tapped && townByCode.get(tapped.stateCode);
  const tappedNote = tapped
    ? (unavailableReason(tappedTown) ?? (statusOf(tapped.stateCode) === 'compared' ? 'Compared' : 'Not compared'))
    : null;

  return (
    <div className="town-map">
      <div ref={canvasRef} className="town-map-canvas">
        <svg
          className={county === null ? 'is-state' : 'is-county'}
          width={size.width}
          height={size.height}
          aria-hidden="true"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHovered(null)}
          onClick={handleTap}
        >
          {scale > 0 && (
            <>
              <g className="map-shapes" style={{ transform: `translate(${offsetX}px, ${offsetY}px) scale(${scale})` }}>
                {map.shapes.map((shape) => (
                  <path
                    key={shape.stateCode}
                    data-code={shape.stateCode}
                    className={shapeClass(shape)}
                    d={shape.path}
                  />
                ))}
                <path className="map-county-borders" d={map.countyBorders} />
              </g>
              <g key={county ?? 'state'} className="map-names">
                {withoutOverlaps(
                  namesToShow().sort((one, other) => Number(other.isViewing) - Number(one.isViewing)),
                ).map((name) => (
                  <text key={name.key} x={name.x} y={name.y} className={name.isViewing ? 'is-viewing' : undefined}>
                    {name.text}
                  </text>
                ))}
              </g>
            </>
          )}
        </svg>
        {county !== null && (
          <button type="button" className="town-map-back" onClick={onShowState}>
            <span aria-hidden="true">‹</span> Whole state
          </button>
        )}
        {hovered && (
          <div className="town-map-tooltip" aria-hidden="true" style={{ left: hovered.x, top: hovered.y }}>
            {hoveredCounty === null ? hovered.municipality.name : `${hoveredCounty} County`}
          </div>
        )}
      </div>

      <div className="town-map-bar">
        {tapped ? (
          <>
            <p role="status">
              <strong>{tapped.name}</strong> <span>{tappedNote}</span>
            </p>
            {tappedTown && tappedTown.key !== focal.key && (
              <button
                type="button"
                className="chooser-view"
                aria-label={`View ${tappedTown.place}`}
                onClick={() => onView(tappedTown.key)}
              >
                View
              </button>
            )}
          </>
        ) : (
          <p>
            {county === null
              ? 'Choose a county to see its towns.'
              : 'Choose a town to compare it, or another county to open it.'}
          </p>
        )}
      </div>
      <ul className="town-map-key" aria-hidden="true">
        {(Object.keys(STATUS_LABELS) as TownStatus[]).map((status) => (
          <li key={status}>
            <span className={`map-swatch is-${status}`} />
            {STATUS_LABELS[status]}
          </li>
        ))}
      </ul>
      <p className="town-map-credit">Boundaries: U.S. Census Bureau, 2024</p>
    </div>
  );
}
