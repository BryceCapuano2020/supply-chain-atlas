import { useEffect, useState } from 'react';
import { MeshBasicMaterial } from 'three';

import { readPalette, type Palette } from './palette';

export interface ScenePalette {
  palette: Palette;
  sea: MeshBasicMaterial;
  land: MeshBasicMaterial;
}

/** The palette read from the design tokens, with the two materials it fills. Disposed on unmount. */
export function useScenePalette(): ScenePalette {
  const [value] = useState(() => {
    const palette = readPalette();
    return {
      palette,
      sea: new MeshBasicMaterial({ color: palette.sea }),
      land: new MeshBasicMaterial({ color: palette.land }),
    };
  });
  useEffect(
    () => () => {
      value.sea.dispose();
      value.land.dispose();
    },
    [value],
  );
  return value;
}
