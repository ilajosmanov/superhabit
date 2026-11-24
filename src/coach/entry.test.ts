import { describe, expect, it } from 'vite-plus/test';

import { MINIMAL } from './__fixtures__/reports';
import { entryOf } from './entry';

const today = '2026-11-23';
const writtenOn = (day: string) => ({ ...MINIMAL, writtenOn: day });

describe('entryOf', () => {
  it('sends everyone without Pro to the paywall, report or not', () => {
    expect(entryOf({ paid: false, alive: [], report: null, today })).toEqual({ kind: 'locked' });
    expect(entryOf({ paid: false, alive: [], report: MINIMAL, today })).toEqual({
      kind: 'locked',
    });
  });

  it('counts each trained day in the last 30 once, from 29 days ago to today', () => {
    const alive = ['2026-10-24', '2026-10-25', '2026-11-23', '2026-11-23'];
    expect(entryOf({ paid: true, alive, report: null, today })).toEqual({
      kind: 'early',
      trained: 2,
      left: 1,
    });
    expect(entryOf({ paid: true, alive: [...alive, '2026-11-10'], report: null, today }).kind).toBe(
      'ready',
    );
  });

  it('keeps a report for 27 days, then asks for the next one once enough days are trained', () => {
    const alive = ['2026-11-01', '2026-11-02', '2026-11-03'];
    expect(entryOf({ paid: true, alive, report: writtenOn('2026-10-27'), today })).toEqual({
      kind: 'kept',
      focus: MINIMAL.review.focus,
    });
    expect(entryOf({ paid: true, alive, report: writtenOn('2026-10-26'), today }).kind).toBe(
      'ready',
    );
  });

  it('keeps showing an old report while too few days are trained for a new one', () => {
    expect(
      entryOf({ paid: true, alive: ['2026-11-20'], report: writtenOn('2026-09-01'), today }),
    ).toEqual({ kind: 'kept', focus: MINIMAL.review.focus });
  });
});
