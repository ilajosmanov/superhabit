import { Redirect, Stack, useGlobalSearchParams, useNavigation } from 'expo-router';
import { CommonActions, StackActions } from 'expo-router/react-navigation';
import { useState } from 'react';
import { Platform } from 'react-native';
import { z } from 'zod';

import {
  countsToLimit,
  fromChallenge,
  overFreeLimit,
  fromShape,
  pickedFor,
  sameAs,
  toChallenge,
  type Draft,
  type Shape,
} from '@/challenges/builder';
import { BuildFlow, useComplexTaken, type BuildSetup } from '@/challenges/components/build-flow';
import { create, edit, join, saveUnstarted } from '@/challenges/library';
import { useLibrary } from '@/challenges/library-live';
import { challengePage } from '@/challenges/library-view';
import { draftOf, startDraft } from '@/coach/coach';
import { useKeptReport } from '@/coach/coach-live';
import { useColors } from '@/components/colors';
import { pushedHeader } from '@/components/screen';
import { useToday } from '@/components/today';

const SHAPES: readonly Shape[] = ['one', 'sets', 'circuit', 'ladder', 'buildup'];

export default function BuildLayout() {
  const params = useGlobalSearchParams<{
    shape?: string;
    exercises?: string | string[];
    copy?: string;
    id?: string;
    coach?: string;
    arena?: string;
  }>();
  const [{ shape, exercises, copy, id, coach, arena }] = useState(params);
  const forArena = arena !== undefined;
  const colors = useColors();
  const navigation = useNavigation();
  const library = useLibrary();
  const day = useToday();
  const from = forArena && z.iso.date().safeParse(arena).success ? arena : day;
  const others = useComplexTaken(id);
  const kept = useKeptReport();
  const back = {
    type: 'button' as const,
    label: 'Back',
    icon: { type: 'sfSymbol' as const, name: 'chevron.backward' as const },
    onPress: () => navigation.goBack(),
  };

  const show = (challengeId: string, run?: string) => () => {
    const state = navigation.getState();
    if (!state) return;
    const [tabs] = state.routes;
    const page = { name: 'challenge/[id]', params: { id: challengeId, ...(run && { run }) } };
    navigation.dispatch(CommonActions.reset({ ...state, index: 1, routes: [tabs, page] }));
  };
  const pick = (challengeId: string) => () =>
    navigation.dispatch(StackActions.popTo('arena/new', { picked: challengeId }, { merge: true }));
  const unstarted = (draft: Draft) => {
    const made = saveUnstarted(toChallenge(draft));
    return made ? pick(made) : null;
  };
  const stack = (setup: BuildSetup) => (
    <BuildFlow setup={setup}>
      <Stack
        screenOptions={{
          ...pushedHeader(colors),
          contentStyle: { backgroundColor: colors.ground },
          animation: 'ios_from_right',
        }}
      >
        <Stack.Screen
          name="index"
          options={Platform.OS === 'ios' ? { unstable_headerLeftItems: () => [back] } : {}}
        />
      </Stack>
    </BuildFlow>
  );

  const fresh = SHAPES.find((one) => one === shape);
  if (fresh) {
    const picked = pickedFor(fresh, exercises);
    if (!picked) return <Redirect href="/create" />;
    return stack({
      initial: fromShape(fresh, picked),
      from,
      action: forArena ? 'Use in arena' : 'Create challenge',
      taken: others,
      startable: !forArena,
      forArena,
      onSave: (draft, start) => {
        if (overFreeLimit(others, draft.parts)) return 'limit';
        if (forArena) return unstarted(draft);
        const made = create(toChallenge(draft), undefined, start);
        return made ? show(made) : null;
      },
    });
  }

  if (coach !== undefined) {
    const suggestion = Number(coach);
    const draft = kept && draftOf(kept.report, suggestion, day);
    if (!draft) return <Redirect href="/" />;
    return stack({
      initial: draft,
      from,
      action: 'Start',
      taken: others,
      startable: true,
      onSave: (changed, start) => {
        if (overFreeLimit(others, changed.parts)) return 'limit';
        const made = startDraft(suggestion, changed, start);
        return made ? show(made) : null;
      },
    });
  }

  const page = challengePage(library, copy ?? id ?? '', day);
  if (copy !== undefined) {
    const ours = page?.suggested ? page.current : null;
    if (!page || !ours) return <Redirect href="/" />;
    if (forArena) {
      return stack({
        initial: fromChallenge(ours),
        from,
        action: 'Use in arena',
        taken: others,
        forArena,
        onSave: (draft) => (sameAs(draft, ours) ? pick(copy) : unstarted(draft)),
      });
    }
    const running = page.joined?.runId;
    return stack({
      initial: fromChallenge(ours),
      from,
      action: 'Join',
      taken: others,
      startable: !running,
      onSave: (draft, start) => {
        if (sameAs(draft, ours)) {
          if (running) return show(copy, running);
          const run = join(copy, start);
          return run ? show(copy, run) : null;
        }
        const made = create(toChallenge(draft), undefined, start);
        return made ? show(made) : null;
      },
    });
  }

  const now = page?.editable ? page.current : null;
  if (!page || !now) return <Redirect href="/" />;
  return stack({
    initial: fromChallenge(now),
    from: (!now.schedule && page.joined?.run.from) || day,
    action: 'Save',
    taken: countsToLimit(now.parts) ? null : others,
    restLocked: !now.schedule,
    onSave: (draft) =>
      sameAs(draft, now) || edit(id ?? '', toChallenge(draft)) ? () => navigation.goBack() : null,
  });
}
