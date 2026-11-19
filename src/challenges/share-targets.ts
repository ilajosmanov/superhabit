export type ShareTarget = 'story' | 'reel' | 'more';

const SHORTEST_REEL = 3;

export type ShareRow = { target: ShareTarget; title: string; note?: string; enabled: boolean };

const TITLES: Record<ShareTarget, string> = {
  story: 'Instagram Story',
  reel: 'Instagram Reel',
  more: 'More…',
};

export function shareRows(seconds: number, instagram: boolean): ShareRow[] {
  const targets: ShareTarget[] = instagram ? ['story', 'reel', 'more'] : ['more'];
  return targets.map((target) => {
    const short = target === 'reel' && seconds > 0 && seconds < SHORTEST_REEL;
    return {
      target,
      title: TITLES[target],
      note: short ? 'Under 3 s' : undefined,
      enabled: !short,
    };
  });
}
