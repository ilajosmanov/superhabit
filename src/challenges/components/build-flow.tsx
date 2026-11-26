import { useRouter } from 'expo-router';
import { createContext, use, useState, type ReactNode } from 'react';

import { useAccount } from '@/account/account-live';
import {
  FREE_COMPLEX_CHALLENGES,
  isComplex,
  isOurs,
  moveStart,
  overFreeLimit,
  type At,
  type Draft,
  type Seam,
} from '@/challenges/builder';
import { useLibrary } from '@/challenges/library-live';
import { complexOnes } from '@/challenges/library-view';
import type { Day } from '@/lib/day';

import { ComplexLimit } from './complex-limit';

export type BuildSetup = {
  initial: Draft;
  from: Day;
  action: string;
  restLocked?: boolean;
  startable?: boolean;
  forArena?: boolean;
  taken: number | null;
  onSave: (draft: Draft, start: Day) => (() => void) | null | 'limit';
};

type Build = BuildSetup & {
  draft: Draft;
  change: (edit: (d: Draft) => Draft) => boolean;
  refuse: () => void;
  moveStart: (to: Day) => void;
  fixed: boolean;
  locked: boolean;
};

const Shared = createContext<Build | null>(null);

export function BuildFlow({ setup, children }: { setup: BuildSetup; children: ReactNode }) {
  const [draft, setDraft] = useState(setup.initial);
  const [from, setFrom] = useState(setup.from);
  const [limited, setLimited] = useState(false);
  const fixed = isOurs(setup.initial.parts);
  const full = setup.taken !== null && setup.taken >= FREE_COMPLEX_CHALLENGES;
  const change = (edit: (d: Draft) => Draft) => {
    const next = edit(draft);
    const refused =
      overFreeLimit(setup.taken, next.parts) && !overFreeLimit(setup.taken, draft.parts);
    if (refused) setLimited(true);
    else setDraft(next);
    return !refused;
  };
  return (
    <Shared
      value={{
        ...setup,
        from,
        draft,
        change,
        refuse: () => setLimited(true),
        moveStart: (to) => {
          setDraft(moveStart(draft, from, to));
          setFrom(to);
        },
        fixed,
        locked: fixed || (full && !isComplex(draft.parts)),
      }}
    >
      {children}
      {limited && <ComplexLimit onClose={() => setLimited(false)} />}
    </Shared>
  );
}

export function useBuild() {
  const value = use(Shared);
  if (!value) throw new Error('useBuild needs BuildFlow above it');
  return value;
}

export function useScreenDraft() {
  const build = useBuild();
  const router = useRouter();
  const [kept, setKept] = useState<Draft | null>(null);
  const leaving = (next: Draft, go: () => void) => {
    if (!build.change(() => next)) return;
    setKept(build.draft);
    go();
  };
  return {
    ...build,
    draft: kept ?? build.draft,
    leaving,
    removing: (next: Draft) =>
      leaving(next, () =>
        next.parts.length === build.draft.parts.length ? router.back() : router.dismissTo('/build'),
      ),
  };
}

export function useComplexTaken(except?: string) {
  const library = useLibrary();
  const { paid } = useAccount();
  return paid ? null : complexOnes(library).filter((id) => id !== except).length;
}

export const BUILD = {
  part: (part: number) => ({ pathname: '/build/part', params: { part } }) as const,
  row: ({ part, step }: At) => ({ pathname: '/build/row', params: { part, step } }) as const,
  rest: ({ part, step }: At) => ({ pathname: '/build/rest', params: { part, step } }) as const,
  seam: ({ part, index }: Seam) =>
    ({ pathname: '/build/add', params: { kind: 'seam', part, step: index } }) as const,
  swap: ({ part, step }: At) =>
    ({ pathname: '/build/add', params: { kind: 'swap', part, step } }) as const,
  newPart: { pathname: '/build/add', params: { kind: 'part' } } as const,
};

export const atOf = (params: { part?: string; step?: string }): At => ({
  part: Number(params.part),
  step: Number(params.step),
});
