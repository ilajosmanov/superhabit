export type CardPlace = { x: number; y: number; width: number };

const INSTAGRAM_SHAPE = 9 / 16;
const BELOW_INSTAGRAM = 0.1;
const MARGIN = 0.05;
export const CARD_WIDTHS = { start: 0.32, least: 0.1, most: 0.8 } as const;

export function reelCrop(wide: number, tall: number) {
  const cut = Math.max(0, (wide - tall * INSTAGRAM_SHAPE) / 2) / wide;
  return { left: cut, right: 1 - cut };
}

export function startPlace(wide: number, tall: number, natural = 1): CardPlace {
  const short = Math.min(wide, tall);
  return {
    x: reelCrop(wide, tall).left + (short * MARGIN) / wide,
    y: BELOW_INSTAGRAM,
    width: Math.min(CARD_WIDTHS.most, Math.max(CARD_WIDTHS.least, CARD_WIDTHS.start * natural)),
  };
}

export function keepOn(place: CardPlace, wide: number, tall: number, aspect: number): CardPlace {
  'worklet';
  const short = Math.min(wide, tall);
  const width = Math.min(CARD_WIDTHS.most, Math.max(CARD_WIDTHS.least, place.width));
  const across = (width * short) / wide;
  const down = (width * short * aspect) / tall;
  return {
    width,
    x: Math.min(1 - across, Math.max(0, place.x)),
    y: Math.min(1 - down, Math.max(0, place.y)),
  };
}
