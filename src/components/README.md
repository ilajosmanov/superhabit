# components

UI every feature may use (the shared layer under `workout/`, `challenges/` and the routes). Nothing here
knows a feature: no challenge, run or workout rules. Controls are the platform's own, from `@expo/ui`: Material
(Jetpack Compose) on Android, SwiftUI on iOS. Build our own only for what the platform has no form of.

A `name.ios.tsx` beside `name.tsx` is that control's iOS version. Metro picks the `.ios.tsx` file on an
iPhone and the plain one on Android, so callers import `./name` and never choose. Both files export the
same names with the same props; change them together.

| File                 | What it is                                                                                                                   | When to use it                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `screen.tsx`         | `Screen`: the page shell (label row, title, scroll, a pinned child, footer, refresh); `GUTTER`                               | every screen; `GUTTER` for widths that fill the content column             |
| `feedback-sheet.tsx` | `FeedbackSheet`: the form every feedback button opens: its words, the caller's questions, a text field and Send              | collecting optional feedback                                               |
| `feedback.ts`        | validates and submits explicit feedback to Sentry; only crash feedback attaches to an error                                  | the feedback sheet                                                         |
| `snackbar.tsx`       | a capsule toast (ours: Material's snackbar takes no Geist); `useSnackbar()` shows a message                                  | in-app confirmations without changing controls                             |
| `sheet.tsx`          | Material's bottom sheet (Android), as tall as what it holds; a footer that can pin above the keyboard                        | a short explanation or a choice over the screen                            |
| `primary-button.tsx` | the lit amber key                                                                                                            | the screen's one action, as a tap                                          |
| `tonal-button.tsx`   | Material's filled tonal button, 60dp tall and sized to its label                                                             | a footer's second action beside the primary                                |
| `text-button.tsx`    | Material's text button in Geist                                                                                              | secondary actions; `edge` at a row's end                                   |
| `icon-button.tsx`    | Material's icon button: a symbol or our own figure, 48dp                                                                     | an action shown as an icon; `checked` for a toggle; `edge` at a row's end  |
| `chip.tsx`           | `Chip`, `ActionChip`, `ChipDivider` and the `ChipRow` that holds them: filter chips in house colours, with an optional count | a filter row or a multi-pick answer                                        |
| `segments.tsx`       | Material's segmented row, as wide as its parent                                                                              | one choice of a few (days, the theme)                                      |
| `today.ts`           | `Today` and `useToday()`: startup's current calendar day                                                                     | providers and screens that update at midnight                              |
| `colors.tsx`         | `useColors()`: the palette in force, light or dark; `Night`: a part that stays dark                                          | a prop that takes a colour value; `Night` around the camera and video      |
| `switch-row.tsx`     | a label, what the value means, and Material's switch                                                                         | an on/off setting                                                          |
| `confirm-dialog.tsx` | the platform's dialog for a choice; `disabled` while its action runs                                                         | before something that can't be undone, or a choice that must be made       |
| `icon.tsx`           | a Material Symbol (its SF Symbol pair on iOS)                                                                                | any icon; whatever holds it says what it means                             |
| `illustrations.tsx`  | our drawn figures: exercises, the die, the empty day, the check-in's `TrackedFigure`; the camera set-up and the dropped bar  | pictures no icon set has                                                   |
| `rep-loop.ts`        | `repAt`: where a figure's rep loop is at a time                                                                              | `ExerciseMotion`'s clock                                                   |
| `waiting.tsx`        | a figure doing reps over a line of text                                                                                      | a full screen while something loads                                        |
| `avatar.tsx`         | your photo, or your initials                                                                                                 | wherever a person is shown                                                 |
| `haptics.ts`         | `haptic(intent)`: what a haptic means (select, detent, toggle, confirm, key), played as each platform's own kind             | our own controls and the Material ones; never iOS's switch, slider, picker |
| `save-failed.ts`     | `saveFailed()`: the alert for a write that didn't go through                                                                 | after a feature's write returns null                                       |

The two palettes (`dark`, `light`) and `COMPOSE_LABEL` (a Compose button's label font) are in `src/theme.ts`.
Classes (`text-chalk`) follow the theme by themselves; a value comes from `useColors()`, never from a
palette by name, except in what is always dark (`workout/`, the video viewer).
