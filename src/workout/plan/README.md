# plan

The workout's plain data and calculations, shared by the runner, stores, server and challenge progress.

| File              | Holds                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| `prescription.ts` | Authored `Challenge`, `Parts`, ladder and growing targets; resolved `Session` and `Goal` contracts   |
| `plan.ts`         | Public plan API, labels, stored JSON readers/writer and `defineChallenge`                            |
| `validation.ts`   | Shape schemas, whole-challenge validation, runnable-session validation and limits                    |
| `resolve.ts`      | `sessionOn`, training-day growth, tests and ladder resolution                                        |
| `expand.ts`       | Flatten resolved blocks and rounds into stable runner step indexes                                   |
| `structures.ts`   | Code authoring: exercise sets, repeated sets, circuits, ladder parts, explicit rungs and composition |
| `schedule.ts`     | Calendar primitives: training/rest days, weekly patterns, resizing and summaries                     |
| `recorded.ts`     | Historical sessions with logged goals, preserving unreached sets and rest gaps                       |
| `results.ts`      | Attempts, finished sets, goal shares and `countedWorkouts` for streaks and the day log               |
| `logged-set.ts`   | Logged-set contract and reader, below stores and results to avoid a type import cycle                |

## Authored parts and runnable sessions

`Challenge.parts: Parts` is a nonempty array of authored parts. Each part contains ordered exercise/rest
steps and either `rounds` or `ladder: { shape, top }`. Goals are reps, seconds or MAX; holds use seconds,
counted exercises reps. A part is a ladder exactly when one of its exercises climbs: a numeric goal with
`climb`, e.g. `{ type: 'reps', n: 10, climb: 2 }` gives 10-12-14-16-18 on rungs 1 to 5. Its other
exercises stay the same on every rung (any goal, growth and tests allowed). An optional
`defaults: { climbs?, grows?, test? }` is the builder's part-wide setting; running a part never reads it.

`sessionOn(challenge, day): Session` resolves one **1-based run day**, including rest days in its
numbering, just like `isRestDay`. It throws for a rest day or a noninteger/out-of-range day. Call it only
on a validated challenge. The result contains ordinary blocks with rounds and plain goals; no authored
formulas or test flags survive. Consumers use `expand(sessionOn(challenge, day))`. Previews use the
first training day for layout, with authored growth endpoints and the final test labelled. Saved results score each recorded set against its logged goal; missing sets score
zero. The try's version supplies stable step indexes on its first training day. Historical views overlay
logged goals; unreached sets use that version's goal on the displayed day when it is a valid training
day, otherwise its first training day (calendar edits can make the original run day unknowable).

A numeric fixed goal may include `last`, for example `{ type: 'reps', n: 10, last: 30 }`. Targets
interpolate linearly with `Math.round` across training days only. Recovery never advances growth.
There must be at least two applicable training days. Endpoints may increase or stay equal (`last >= n`); decreasing endpoints (tapers) are refused. MAX never grows. On a climbing goal `n` and `last`
are the first rung on day 1 and on the last day; the climb stays.

An exercise row in an ordinary part may include `test: true`. Its goal becomes MAX on the last training
day (even when the calendar ends with recovery). Tests need at least two training days. With growth,
`last` applies to the last non-test training day, requiring at least three training days in total.
A climbing row cannot be tested: MAX would replace the climb.

Ladders resolve to one single-round block per rung. `top` is an integer at least two:

- `up`: 1 through top.
- `down`: top through 1.
- `updown`: 1 through top and back to 1, with the peak once.

A climbing goal resolves to first rung on the day + climb × (rung − 1); every climb is at least 1, so
nothing counts down against the rungs. A closing rest separates rungs and any following part; the last closing
rest of the workout is omitted. Ordinary repeated parts likewise use a closing rest between rounds;
`expand` drops the workout's last rest. Explicit single-round blocks must not end the workout on rest.
Rests cannot start a workout or occur consecutively, including across rounds or parts.

`dailyTotal: true` means saved tries add up across the day. It requires exactly one ordinary part,
one round, one exercise row and no rests. Its finite goal may grow; MAX and tests are forbidden.

`defineChallenge` throws the validation problems as a newline-separated list. `readChallengePlan`
returns null for invalid or unknown data and requires `days` and `dailyTotal` as well as the stored
plan, whose optional envelope carries the schedule. Both use `validateChallenge`: the app and sync
server accept the same prescriptions. Numeric goals and growth endpoints are capped at 10,000; a ladder's
top rung (the last day's first rung + climb × (top − 1)) must also fit this cap.
Limits are 365 calendar days and 200 resolved exercise sets per
workout, checked before expanding. Growth/tests preserve shape and therefore set indexes across days.

## Code authoring

```ts
import { defineChallenge } from '@/workout/plan/plan';
import { exerciseSet, ladderPart } from '@/workout/plan/structures';

const challenge = defineChallenge({
  name: 'Push-up pyramid with squats',
  days: 7,
  restartOnMiss: false,
  dailyTotal: false,
  parts: ladderPart({
    shape: 'updown',
    top: 5,
    exercises: [
      { exercise: 'pushup', goal: { type: 'reps', n: 5, climb: 1 } },
      exerciseSet('squat', 30),
    ],
    restBetweenRungs: 30,
  }),
});
```

`exerciseSet` chooses reps or seconds from the exercise registry; `'max'` is open-ended. `sets` repeats
one exercise, `circuit` repeats ordered exercises, and `session` joins parts. `restBetweenExercises`
and `restBetweenRounds` are independent. Zero omits a rest; negative/fractional rests are rejected.
`ladderPart` accepts climbing or fixed rows and independent rests between exercises and rungs. The
explicit-rungs `ladder` remains for frozen prescriptions and for exercises that count down while others
count up (ours' push-up squat crossover). Constructors check structure;
`defineChallenge` validates the actual duration, calendar and daily-total setting.

## Recovery and stored JSON

`Challenge.schedule` optionally lists `'training' | 'rest'`, one entry per calendar day, including at
least one training day. Without it every day is training. Day 1 is the join day, not Monday.
`weeklySchedule(28, [1, 3, 5])` authors a calendar; `resizeSchedule` truncates or repeats its pattern.

`storedPlan` keeps the existing storage shapes: an array of parts, or
`{ type: 'scheduled', session: parts, schedule }`. The envelope's `session` key is a storage field;
`Challenge` has only `parts`. Old plain arrays remain valid without a migration. `readPlan` reads only
plain resolved sessions; `readGoal` reads only resolved logged goals. Authored formulas require the
whole-challenge reader so they cannot bypass calendar and daily-total validation.
