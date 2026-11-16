import { useRouter } from 'expo-router';
import { createContext, use, useState, type ReactNode } from 'react';

import { useAccount } from '@/account/account-live';
import {
  FREE_COMPLEX_CHALLENGES,
  isComplex,
  isOurs,
  overFreeLimit,
  type At,
  type Draft,
  type Seam,
} from '@/challenges/builder';
import { useLibrary } from '@/challenges/library-live';
import { complexOnes } from '@/challenges/library-view';
import type { Day } from '@/lib/day';

import { ComplexLimit } from './complex-limit';

/** What opened the builder: the draft it starts from, day 1, its button and what saving does. */
export type BuildSetup = {
  initial: Draft;
  from: Day;
  action: string;
  restLocked?: boolean;
  /** How many other complex challenges you have, which the free limit counts; null when it doesn't apply. */
  taken: number | null;
  /**
   * Saves the draft and returns where to go next; null when saving failed, 'limit' when the free limit
   * refused it (the builder stays).
   */
  onSave: (draft: Draft) => (() => void) | null | 'limit';
};

type Build = BuildSetup & {
  draft: Draft;
  /** Takes the change; false when the free limit refused it (and said so). */
  change: (edit: (d: Draft) => Draft) => boolean;
  /** Says the free limit stops what was asked. */
  refuse: () => void;
  /** One of ours (`isOurs`): only its numbers change, so swap and remove are off too. */
  fixed: boolean;
  /** Fixed, or simple with the free complex challenges taken: + and Sets or Ladder are off. */
  locked: boolean;
};

const Shared = createContext<Build | null>(null);

/**
 * The draft the builder's screens share: one copy, held for as long as the builder's stack is open. Every
 * change passes here, so none makes a simple challenge complex past the free limit, from any screen.
 */
export function BuildFlow({ setup, children }: { setup: BuildSetup; children: ReactNode }) {
  const [draft, setDraft] = useState(setup.initial);
  const [limited, setLimited] = useState(false);
  const fixed = isOurs(setup.initial.parts);
  const full = setup.taken !== null && setup.taken >= FREE_COMPLEX_CHALLENGES;
  const change = (edit: (d: Draft) => Draft) => {
    const next = edit(draft);
    // One that counts already (made from a link) may change; saving it is refused instead.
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
        draft,
        change,
        refuse: () => setLimited(true),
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

/**
 * A builder screen's draft. A change that ends the screen leaves it showing the draft it had, so it slides
 * away unchanged: not the row or part that moved into a removed one's place, nor a + page's exercises
 * reordered for the part it just added (React Native fails to move those views while the screen is replaced).
 */
export function useScreenDraft() {
  const build = useBuild();
  const router = useRouter();
  const [kept, setKept] = useState<Draft | null>(null);
  /** Saves `next` and leaves by `go`; stays when the free limit refuses it. */
  const leaving = (next: Draft, go: () => void) => {
    if (!build.change(() => next)) return;
    setKept(build.draft);
    go();
  };
  return {
    ...build,
    draft: kept ?? build.draft,
    leaving,
    /** Saves `next`, without the screen's item, and leaves: back, or to the builder when its part went too. */
    removing: (next: Draft) =>
      leaving(next, () =>
        next.parts.length === build.draft.parts.length ? router.back() : router.dismissTo('/build'),
      ),
  };
}

/** How many complex challenges you have but `except`, which the free limit counts; null when you pay. */
export function useComplexTaken(except?: string) {
  const library = useLibrary();
  const { paid } = useAccount();
  return paid ? null : complexOnes(library).filter((id) => id !== except).length;
}

/** The builder's screens, pushed over it. */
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

/** A screen's `part` and `step` params as numbers. */
export const atOf = (params: { part?: string; step?: string }): At => ({
  part: Number(params.part),
  step: Number(params.step),
});
