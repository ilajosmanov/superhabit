/** Where a take goes from the replay: Instagram's Story or Reel editor, or the system share sheet. */
export type ShareTarget = 'story' | 'reel' | 'more';

/** The lengths Instagram takes (s), from Meta's sharing docs: Stories up to 20, Reels 3 to 60. */
const LONGEST = { story: 20, reel: 60 } as const;
const SHORTEST_REEL = 3;

/**
 * Whether a take of `seconds` can go to `target`, and how. `keep`: send only its last that many seconds
 * (the end of a set holds the hardest reps and the final count), trimmed by the copy, which measures the
 * file itself. `note`: what the menu says beside the target. A length not known yet (0) keeps the limit,
 * so the copy trims it if it must.
 */
export type Fit = { ok: true; keep?: number; note?: string } | { ok: false; note: string };

export function fit(target: ShareTarget, seconds: number): Fit {
  if (target === 'more') return { ok: true };
  const longest = LONGEST[target];
  if (!(seconds > 0)) return { ok: true, keep: longest };
  if (target === 'reel' && seconds < SHORTEST_REEL) return { ok: false, note: 'Under 3 s' };
  if (seconds > longest) return { ok: true, keep: longest, note: `Last ${longest} s` };
  return { ok: true };
}

/** A copy is made for the mark (free users) or to trim; otherwise the take itself is sent. */
export const needsCopy = (fitted: Fit, marked: boolean) =>
  fitted.ok && (marked || fitted.keep !== undefined);

/** A place the share menu offers: its words, a note beside them ("Last 20 s"), and whether it can be picked. */
export type ShareRow = { target: ShareTarget; title: string; note?: string; enabled: boolean };

const TITLES: Record<ShareTarget, string> = {
  story: 'Instagram Story',
  reel: 'Instagram Reel',
  more: 'More…',
};

/** The share menu for a take of `seconds`: Instagram's two first when it is on the phone, then More…. */
export function shareRows(seconds: number, instagram: boolean): ShareRow[] {
  const targets: ShareTarget[] = instagram ? ['story', 'reel', 'more'] : ['more'];
  return targets.map((target) => {
    const fitted = fit(target, seconds);
    return { target, title: TITLES[target], note: fitted.note, enabled: fitted.ok };
  });
}
