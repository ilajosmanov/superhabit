import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import {
  fromChallenge,
  fromShape,
  pickedFor,
  sameAs,
  toChallenge,
  type Shape,
} from '@/challenges/builder';
import { ChallengeBuilder } from '@/challenges/components/challenge-builder';
import { create, edit, join } from '@/challenges/library';
import { useLibrary } from '@/challenges/library-live';
import { challengePage } from '@/challenges/library-view';
import { useToday } from '@/components/today';

const SHAPES: readonly Shape[] = ['one', 'sets', 'circuit', 'ladder', 'buildup'];

/**
 * The builder (design 25b). `?shape=&exercises=` starts a new challenge from a shape filled with the
 * exercises picked for it (comma-separated), joined from today; `?copy=` is
 * one of ours: unchanged it joins ours, changed it becomes yours; `?id=` edits one you made, as a new
 * version. A daily run follows it from its next workout; a run on a calendar keeps the version it joined
 * (its days are fixed), so the edit reaches the next join.
 */
export default function BuildScreen() {
  const { shape, exercises, copy, id } = useLocalSearchParams<{
    shape?: string;
    exercises?: string | string[];
    copy?: string;
    id?: string;
  }>();
  const router = useRouter();
  const library = useLibrary();
  const day = useToday();

  /** The new challenge (or run) on its page; back from it goes to the tabs. */
  const show = (challengeId: string, run?: string) => () => {
    router.dismissAll();
    router.push({
      pathname: '/challenge/[id]',
      params: run ? { id: challengeId, run } : { id: challengeId },
    });
  };

  const fresh = SHAPES.find((one) => one === shape);
  if (fresh) {
    // A link we can't build from goes back to picking.
    const picked = pickedFor(fresh, exercises);
    if (!picked) return <Redirect href="/create" />;
    return (
      <ChallengeBuilder
        initial={fromShape(fresh, picked)}
        from={day}
        action="Create challenge"
        onSave={(draft) => {
          const made = create(toChallenge(draft));
          return made ? show(made) : null;
        }}
      />
    );
  }

  const page = challengePage(library, copy ?? id ?? '', day);
  if (copy !== undefined) {
    const ours = page?.suggested ? page.current : null;
    // A stale link.
    if (!page || !ours) return <Redirect href="/" />;
    const running = page.joined?.runId;
    return (
      <ChallengeBuilder
        initial={fromChallenge(ours)}
        from={day}
        action="Join"
        onSave={(draft) => {
          if (sameAs(draft, ours)) {
            // Unchanged and already in it: its page, not a second run.
            if (running) return show(copy, running);
            const run = join(copy);
            return run ? show(copy, run) : null;
          }
          const made = create(toChallenge(draft));
          return made ? show(made) : null;
        }}
      />
    );
  }

  // A stale link, or someone else's challenge.
  const now = page?.editable ? page.current : null;
  if (!page || !now) return <Redirect href="/" />;
  return (
    <ChallengeBuilder
      initial={fromChallenge(now)}
      // The calendar's day 1: your run's start when it follows the edit, else the next join's, today.
      from={(!now.schedule && page.joined?.run.from) || day}
      action="Save"
      restLocked={!now.schedule}
      // Nothing changed: no new version to sync.
      onSave={(draft) =>
        sameAs(draft, now) || edit(id ?? '', toChallenge(draft)) ? () => router.back() : null
      }
    />
  );
}
