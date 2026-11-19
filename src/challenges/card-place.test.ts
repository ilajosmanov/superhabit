import { describe, expect, it } from 'vite-plus/test';

import { keepOn, reelCrop, startPlace } from './card-place';

describe('where the live card goes', () => {
  it('starts top-left, inside what a Reel keeps of a 3:4 take', () => {
    // A 9:16 crop of 720 × 960 keeps the middle 540 px: 90 off each side.
    expect(reelCrop(720, 960)).toEqual({ left: 0.125, right: 0.875 });
    expect(startPlace(720, 960)).toEqual({ x: 0.125 + 36 / 720, y: 0.1, width: 0.32 });
    expect(reelCrop(720, 1280).left).toBe(0);
    // A card half the usual width starts half as wide, at the same scale.
    expect(startPlace(720, 960, 0.5).width).toBe(0.16);
  });

  it('stays whole on the video, between its smallest and largest size', () => {
    // A card half as tall as it is wide.
    expect(keepOn({ x: -0.2, y: 0.95, width: 0.4 }, 720, 960, 0.5)).toEqual({
      x: 0,
      y: 1 - (0.4 * 720 * 0.5) / 960,
      width: 0.4,
    });
    expect(keepOn({ x: 0.1, y: 0.1, width: 2 }, 720, 960, 0.5).width).toBe(0.8);
    expect(keepOn({ x: 0.1, y: 0.1, width: 0.02 }, 720, 960, 0.5).width).toBe(0.1);
  });
});
