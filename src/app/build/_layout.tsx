import { Redirect, Stack, useGlobalSearchParams, useNavigation } from 'expo-router';
import { CommonActions } from 'expo-router/react-navigation';
import { useState } from 'react';

import {
  countsToLimit,
  fromChallenge,
  overFreeLimit,
  fromShape,
  pickedFor,
  sameAs,
  toChallenge,
  type Shape,
} from '@/challenges/builder';
import { BuildFlow, useComplexTaken, type BuildSetup } from '@/challenges/components/build-flow';
import { create, edit, join } from '@/challenges/library';
import { useLibrary } from '@/challenges/library-live';
import { challengePage } from '@/challenges/library-view';
import { useColors } from '@/components/colors';
import { pushedHeader } from '@/components/screen';
import { useToday } from '@/components/today';

const SHAPES: readonly Shape[] = ['one', 'sets', 'circuit', 'ladder', 'buildup'];

/**
 * The builder (design 25b) and the screens pushed over it (a part, a row, a rest, the + page), sharing one
 * draft. `?shape=&exercises=` starts a new challenge from a shape filled with the exercises picked for it
 * (comma-separated), joined from today; `?copy=` is one of ours: unchanged it joins ours, changed it
 * becomes yours; `?id=` edits one you made, as a new version. A daily run follows it from its next
 * workout; a run on a calendar keeps the version it joined (its days are fixed), so the edit reaches the
 * next join.
 */
export default function BuildLayout() {
  const params = useGlobalSearchParams<{
    shape?: string;
    exercises?: string | string[];
    copy?: string;
    id?: string;
  }>();
  // The link that opened the builder: the screens pushed over it bring their own params.
  const [{ shape, exercises, copy, id }] = useState(params);
  const colors = useColors();
  // This stack's place in the app's stack, to leave it whole.
  const navigation = useNavigation();
  const library = useLibrary();
  const day = useToday();
  // The one being edited counts as itself, not as another.
  const others = useComplexTaken(id);

  /**
   * The new challenge (or run) on its page; back from it goes to the tabs. One step, so the page slides
   * in over the builder: a pop to the tabs and then a push showed the tabs for a moment in between.
   */
  const show = (challengeId: string, run?: string) => () => {
    const state = navigation.getState();
    if (!state) return;
    const [tabs] = state.routes;
    const page = { name: 'challenge/[id]', params: { id: challengeId, ...(run && { run }) } };
    navigation.dispatch(CommonActions.reset({ ...state, index: 1, routes: [tabs, page] }));
  };
  const stack = (setup: BuildSetup) => (
    <BuildFlow setup={setup}>
      <Stack
        screenOptions={{
          ...pushedHeader(colors),
          contentStyle: { backgroundColor: colors.ground },
          animation: 'ios_from_right',
        }}
      />
    </BuildFlow>
  );

  const fresh = SHAPES.find((one) => one === shape);
  if (fresh) {
    // A link we can't build from goes back to picking.
    const picked = pickedFor(fresh, exercises);
    if (!picked) return <Redirect href="/create" />;
    return stack({
      initial: fromShape(fresh, picked),
      from: day,
      action: 'Create challenge',
      taken: others,
      onSave: (draft) => {
        // Only a link starts one that counts: `BuildFlow` keeps the rest within the limit as they change.
        if (overFreeLimit(others, draft.parts)) return 'limit';
        const made = create(toChallenge(draft));
        return made ? show(made) : null;
      },
    });
  }

  const page = challengePage(library, copy ?? id ?? '', day);
  if (copy !== undefined) {
    const ours = page?.suggested ? page.current : null;
    // A stale link.
    if (!page || !ours) return <Redirect href="/" />;
    const running = page.joined?.runId;
    return stack({
      initial: fromChallenge(ours),
      from: day,
      action: 'Join',
      taken: others,
      onSave: (draft) => {
        if (sameAs(draft, ours)) {
          // Unchanged and already in it: its page, not a second run.
          if (running) return show(copy, running);
          const run = join(copy);
          return run ? show(copy, run) : null;
        }
        // Changed, it becomes yours.
        const made = create(toChallenge(draft));
        return made ? show(made) : null;
      },
    });
  }

  // A stale link, or someone else's challenge.
  const now = page?.editable ? page.current : null;
  if (!page || !now) return <Redirect href="/" />;
  return stack({
    initial: fromChallenge(now),
    // The calendar's day 1: your run's start when it follows the edit, else the next join's, today.
    from: (!now.schedule && page.joined?.run.from) || day,
    action: 'Save',
    // One that counts is counted already: its edits are free.
    taken: countsToLimit(now.parts) ? null : others,
    restLocked: !now.schedule,
    // Nothing changed: no new version to sync.
    onSave: (draft) =>
      sameAs(draft, now) || edit(id ?? '', toChallenge(draft)) ? () => navigation.goBack() : null,
  });
}
