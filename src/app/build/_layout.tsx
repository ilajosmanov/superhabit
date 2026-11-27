import { Redirect, Stack, useGlobalSearchParams, useNavigation } from 'expo-router';
import { CommonActions, StackActions } from 'expo-router/react-navigation';
import { useState } from 'react';
import { Platform } from 'react-native';

import {
  countsToLimit,
  fromChallenge,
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
  const pick = (challengeId: string) => () => {
    const state = navigation.getState();
    if (!state) return;
    if (state.routes.some(({ name }) => name === 'arena/new')) {
      navigation.dispatch(
        StackActions.popTo('arena/new', { picked: challengeId }, { merge: true }),
      );
      return;
    }
    const [tabs] = state.routes;
    const form = { name: 'arena/new', params: { picked: challengeId } };
    navigation.dispatch(CommonActions.reset({ ...state, index: 1, routes: [tabs, form] }));
  };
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
    const initial = fromShape(fresh, picked);
    if (forArena)
      return stack({
        initial,
        action: 'Use in arena',
        taken: others,
        onSave: unstarted,
      });
    return stack({
      initial,
      action: 'Create challenge',
      taken: others,
      onStart: (draft, start) => {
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
      action: 'Start',
      taken: others,
      onStart: (changed, start) => {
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
        action: 'Use in arena',
        taken: others,
        onSave: (draft) => (sameAs(draft, ours) ? pick(copy) : unstarted(draft)),
      });
    }
    return stack({
      initial: fromChallenge(ours),
      action: 'Join',
      taken: others,
      onStart: (draft, start) => {
        if (sameAs(draft, ours)) {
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
    action: 'Save',
    taken: countsToLimit(now.parts) ? null : others,
    onSave: (draft) =>
      sameAs(draft, now) || edit(id ?? '', toChallenge(draft)) ? () => navigation.goBack() : null,
  });
}
