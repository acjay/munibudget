/** A hook that downloads the map of every municipality, the first time that a component using it is shown. */

import { useEffect, useState } from 'react';

import { parseTownMap, type TownMap } from './boundaries.ts';

/** The map, once it has downloaded, or whether it is still on its way or could not be loaded. */
export type MapState = { kind: 'loading' } | { kind: 'ready'; map: TownMap } | { kind: 'failed' };

export function useTownMap(): MapState {
  const [mapState, setMapState] = useState<MapState>({ kind: 'loading' });

  useEffect(() => {
    let isCurrent = true;
    import('./boundaries.json')
      .then((module) => parseTownMap(module.default))
      .then((map): MapState => ({ kind: 'ready', map }))
      .catch((): MapState => ({ kind: 'failed' }))
      .then((state) => {
        if (isCurrent) {
          setMapState(state);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  return mapState;
}
