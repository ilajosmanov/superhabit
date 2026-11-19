export type ShareTarget = 'story' | 'reel' | 'more';

const LONGEST = { story: 20, reel: 60 } as const;
const SHORTEST_REEL = 3;

export type Fit = { ok: true; keep?: number; note?: string } | { ok: false; note: string };

export function fit(target: ShareTarget, seconds: number): Fit {
  if (target === 'more') return { ok: true };
  const longest = LONGEST[target];
  if (!(seconds > 0)) return { ok: true, keep: longest };
  if (target === 'reel' && seconds < SHORTEST_REEL) return { ok: false, note: 'Under 3 s' };
  if (seconds > longest) return { ok: true, keep: longest, note: `Last ${longest} s` };
  return { ok: true };
}

export const needsCopy = (fitted: Fit, marked: boolean) =>
  fitted.ok && (marked || fitted.keep !== undefined);

export type ShareRow = { target: ShareTarget; title: string; note?: string; enabled: boolean };

const TITLES: Record<ShareTarget, string> = {
  story: 'Instagram Story',
  reel: 'Instagram Reel',
  more: 'More…',
};

export function shareRows(seconds: number, instagram: boolean): ShareRow[] {
  const targets: ShareTarget[] = instagram ? ['story', 'reel', 'more'] : ['more'];
  return targets.map((target) => {
    const fitted = fit(target, seconds);
    return { target, title: TITLES[target], note: fitted.note, enabled: fitted.ok };
  });
}
