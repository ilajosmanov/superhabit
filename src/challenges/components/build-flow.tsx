import { useRouter } from 'expo-router';
import { createContext, use, useState, type ReactNode } from 'react';

import type { At, Draft, Seam } from '@/challenges/builder';
import type { Day } from '@/lib/day';

/** What opened the builder: the draft it starts from, day 1, its button and what saving does. */
export type BuildSetup = {
  initial: Draft;
  from: Day;
  action: string;
  restLocked?: boolean;
  /** Saves the draft and returns where to go next, or null when saving failed (the builder stays). */
  onSave: (draft: Draft) => (() => void) | null;
};

type Build = BuildSetup & { draft: Draft; change: (next: (d: Draft) => Draft) => void };

const Shared = createContext<Build | null>(null);

/** The draft the builder's screens share: one copy, held for as long as the builder's stack is open. */
export function BuildFlow({ setup, children }: { setup: BuildSetup; children: ReactNode }) {
  const [draft, setDraft] = useState(setup.initial);
  return <Shared value={{ ...setup, draft, change: setDraft }}>{children}</Shared>;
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
  /** Saves `next` and leaves by `go`. */
  const leaving = (next: Draft, go: () => void) => {
    setKept(build.draft);
    build.change(() => next);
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
