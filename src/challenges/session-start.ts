import { useState } from 'react';

import { sessionChallenge, type Library } from './library-view';
import { today } from '@/lib/day';

export function useSessionStart(library: Library, id: string, workoutId: string) {
  const [start] = useState(() => new Date());
  const [{ challenge, target, run: startedRun }] = useState(() =>
    sessionChallenge(library, id, today(start)),
  );
  const { run } = sessionChallenge(library, id, today(start), {
    workoutId,
    versionId: target.versionId,
  });
  return { start, challenge, target, run, day: startedRun?.day ?? 1 };
}
