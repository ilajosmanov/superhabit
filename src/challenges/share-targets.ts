export type ShareTarget = 'story' | 'reel' | 'more';
import { t } from 'i18next';

const SHORTEST_REEL = 3;

export type ShareRow = { target: ShareTarget; title: string; note?: string; enabled: boolean };

const TARGETS: ShareTarget[] = ['story', 'reel', 'more'];

function noteFor(target: ShareTarget, seconds: number, instagram: boolean | null) {
  if (target === 'more') return undefined;
  if (instagram === false) return t('challenges:share.notInstalled');
  if (target === 'reel' && seconds > 0 && seconds < SHORTEST_REEL)
    return t('challenges:share.tooShort');
  return undefined;
}

export function shareRows(seconds: number, instagram: boolean | null): ShareRow[] {
  return TARGETS.map((target) => {
    const note = noteFor(target, seconds, instagram);
    return { target, title: t(`challenges:share.${target}`), note, enabled: !note };
  });
}
