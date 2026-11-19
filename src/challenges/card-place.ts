/**
 * Where the live card goes on a video, as the user leaves it: its top-left corner as parts of the video's
 * width and height, and its width as a part of the video's short side.
 */
export type CardPlace = { x: number; y: number; width: number };

/** The shape Instagram fills: a wider video loses its sides in a Reel. */
const INSTAGRAM_SHAPE = 9 / 16;
/** Instagram's own top row (a Reel's title, a Story's name) covers about the top tenth. */
const BELOW_INSTAGRAM = 0.1;
/** From the edge, as a part of the short side. */
const MARGIN = 0.05;
/**
 * The card's width to start with (for a card of `natural` 1; its width follows what it holds), and as
 * small and as large as it can be made (parts of the short side).
 */
export const CARD_WIDTHS = { start: 0.32, least: 0.1, most: 0.8 } as const;

/** What a Reel keeps of a video `wide` × `tall`: the left and right edges of its 9:16 middle, as parts of the width. */
export function reelCrop(wide: number, tall: number) {
  const cut = Math.max(0, (wide - tall * INSTAGRAM_SHAPE) / 2) / wide;
  return { left: cut, right: 1 - cut };
}

/**
 * Where the card starts: top-left, inside what a Reel keeps, below Instagram's top row, at the same
 * scale whatever it holds: `natural` is its width at that scale, as a part of the start width.
 */
export function startPlace(wide: number, tall: number, natural = 1): CardPlace {
  const short = Math.min(wide, tall);
  return {
    x: reelCrop(wide, tall).left + (short * MARGIN) / wide,
    y: BELOW_INSTAGRAM,
    width: Math.min(CARD_WIDTHS.most, Math.max(CARD_WIDTHS.least, CARD_WIDTHS.start * natural)),
  };
}

/**
 * `place` kept whole on the video `wide` × `tall`, for a card whose height is `aspect` of its width: its
 * width within the limits, its corner moved in so that none of it is off the video.
 */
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
