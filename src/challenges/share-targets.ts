export type ShareTarget = 'story' | 'reel' | 'more';

const SHORTEST_REEL = 3;

export type ShareRow = { target: ShareTarget; title: string; note?: string; enabled: boolean };

const TITLES: Record<ShareTarget, string> = {
  story: 'Instagram Story',
  reel: 'Instagram Reel',
  more: 'More…',
};

const TARGETS: ShareTarget[] = ['story', 'reel', 'more'];

function noteFor(target: ShareTarget, seconds: number, instagram: boolean | null) {
  if (target === 'more') return undefined;
  if (instagram === false) return 'Not installed';
  if (target === 'reel' && seconds > 0 && seconds < SHORTEST_REEL) return 'Under 3 s';
  return undefined;
}

export function shareRows(seconds: number, instagram: boolean | null): ShareRow[] {
  return TARGETS.map((target) => {
    const note = noteFor(target, seconds, instagram);
    return { target, title: TITLES[target], note, enabled: !note };
  });
}
