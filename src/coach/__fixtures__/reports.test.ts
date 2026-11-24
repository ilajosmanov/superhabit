import { describe, expect, it } from 'vite-plus/test';

import { REPORTS } from './reports';
import { readReport } from '@/coach/report';
import { reviewOf } from '@/coach/review';

describe('fixture reports', () => {
  it.each(Object.entries(REPORTS))('%s passes readReport', (_, report) => {
    expect(reviewOf(report.month).safeParse(report.review).error).toBeUndefined();
    expect(readReport(report)).toEqual(report);
  });
});
