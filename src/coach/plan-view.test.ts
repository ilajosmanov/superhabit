import { describe, expect, it } from 'vite-plus/test';

import { FOUR, FULL, FULL_NEXT, MINIMAL_NEXT } from './__fixtures__/reports';
import { addedText, addLabel, flipIn, picking, planNote, untickedIn } from './plan-view';

const nth = (suggestions: typeof FULL_NEXT.suggestions, i: number) => {
  const found = suggestions[i];
  if (!found) throw new Error(String(i));
  return found;
};

describe('planNote', () => {
  it('says how often a week and what one day holds', () => {
    expect(planNote(nth(FULL_NEXT.suggestions, 0), 4)).toBe('4 A WEEK · 3 ROUNDS');
    expect(planNote(nth(FULL_NEXT.suggestions, 2), 4)).toBe('4 A WEEK · 7 RUNGS');
    expect(planNote(nth(MINIMAL_NEXT.suggestions, 0), 7)).toBe('EVERY DAY · 1 ROUND');
  });
});

describe('picking', () => {
  it('picks every suggestion not added yet unless its tick was taken off', () => {
    expect(picking(3, {}, [])).toEqual({ open: [0, 1, 2], picked: [0, 1, 2], anyAdded: false });
    expect(picking(3, {}, [1])).toEqual({ open: [0, 1, 2], picked: [0, 2], anyAdded: false });
    expect(picking(3, { 0: 'c1' }, [1])).toEqual({ open: [1, 2], picked: [2], anyAdded: true });
    expect(picking(3, { 0: 'c1', 1: 'c2', 2: 'c3' }, [])).toEqual({
      open: [],
      picked: [],
      anyAdded: true,
    });
  });
});

describe('untickedIn', () => {
  it('keeps the ticks for the plan they were taken off, even read again', () => {
    const unticked = flipIn(flipIn(null, FULL, 1), FULL, 2);
    expect(untickedIn(unticked, FULL)).toEqual([1, 2]);
    expect(untickedIn(unticked, structuredClone(FULL))).toEqual([1, 2]);
    expect(untickedIn(flipIn(unticked, FULL, 1), FULL)).toEqual([2]);
  });

  it('ticks every suggestion again in another review whose plan is the same', () => {
    const later = { ...FULL, writtenOn: '2026-12-23', review: { ...FULL.review, focus: 'Later' } };
    expect(untickedIn(flipIn(null, FULL, 0), later)).toEqual([]);
  });

  it('ticks every suggestion again once a different plan is shown', () => {
    const unticked = flipIn(null, FULL, 1);
    expect(untickedIn(null, FULL)).toEqual([]);
    expect(untickedIn(unticked, FOUR)).toEqual([]);
    expect(untickedIn(flipIn(unticked, FOUR, 0), FOUR)).toEqual([0]);
  });
});

describe('addLabel', () => {
  it('follows the ticks, and asks for one when none is ticked', () => {
    expect(addLabel(3)).toBe('Add 3 to my challenges');
    expect(addLabel(1)).toBe('Add 1 to my challenges');
    expect(addLabel(0)).toBe('Pick at least one');
  });
});

describe('addedText', () => {
  it('says how many were added and that they start today', () => {
    expect(addedText(3)).toBe('3 challenges added. Day 1 is today.');
    expect(addedText(1)).toBe('1 challenge added. Day 1 is today.');
  });
});
