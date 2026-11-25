import { Redirect, Stack, useGlobalSearchParams, useNavigation } from 'expo-router';
import { CommonActions } from 'expo-router/react-navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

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

export default function BuildLayout() {
  const params = useGlobalSearchParams<{
    shape?: string;
    exercises?: string | string[];
    copy?: string;
    id?: string;
  }>();
  const [{ shape, exercises, copy, id }] = useState(params);
  const colors = useColors();
  const { t } = useTranslation('challenges');
  const navigation = useNavigation();
  const library = useLibrary();
  const day = useToday();
  const others = useComplexTaken(id);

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
    const picked = pickedFor(fresh, exercises);
    if (!picked) return <Redirect href="/create" />;
    return stack({
      initial: fromShape(fresh, picked),
      from: day,
      action: t('build.create'),
      taken: others,
      onSave: (draft) => {
        if (overFreeLimit(others, draft.parts)) return 'limit';
        const made = create(toChallenge(draft));
        return made ? show(made) : null;
      },
    });
  }

  const page = challengePage(library, copy ?? id ?? '', day);
  if (copy !== undefined) {
    const ours = page?.suggested ? page.current : null;
    if (!page || !ours) return <Redirect href="/" />;
    const running = page.joined?.runId;
    return stack({
      initial: fromChallenge(ours),
      from: day,
      action: t('build.join'),
      taken: others,
      onSave: (draft) => {
        if (sameAs(draft, ours)) {
          if (running) return show(copy, running);
          const run = join(copy);
          return run ? show(copy, run) : null;
        }
        const made = create(toChallenge(draft));
        return made ? show(made) : null;
      },
    });
  }

  const now = page?.editable ? page.current : null;
  if (!page || !now) return <Redirect href="/" />;
  return stack({
    initial: fromChallenge(now),
    from: (!now.schedule && page.joined?.run.from) || day,
    action: t('build.save'),
    taken: countsToLimit(now.parts) ? null : others,
    restLocked: !now.schedule,
    onSave: (draft) =>
      sameAs(draft, now) || edit(id ?? '', toChallenge(draft)) ? () => navigation.goBack() : null,
  });
}
